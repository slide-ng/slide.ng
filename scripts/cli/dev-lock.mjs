// One deck runs one dev server, and one build or export at a time: a second one would replace the working copy of the app
// (.slide-ng/app, app-build, app-export) under the first. Both checks run before anything is written.
import {
  closeSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

// The start time of a process (Linux: field 22 of /proc/<pid>/stat), so that a pid another program has taken since is not
// mistaken for the server that wrote the lock. Undefined where that is not known.
const startTime = (pid) => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
  } catch {
    return undefined;
  }
};

const alive = (pid, started) => {
  try {
    process.kill(pid, 0);
  } catch (e) {
    return e.code === 'EPERM'; // there, but someone else's
  }
  const now = started && startTime(pid);
  return !now || now === started;
};

const readLock = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null; // absent or unreadable: nothing holds it
  }
};

const holds = (held) =>
  Boolean(held?.pid && held.pid !== process.pid && alive(held.pid, held.started));

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Creates the lock whole or not at all: the content is written to a file of its own first and linked to the lock name
// (which fails when the lock exists), so nobody reads a half written lock. Where links are not possible the file is created
// directly. Returns false when the lock exists.
function create(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  try {
    linkSync(tmp, file);
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    try {
      writeFileSync(file, text, { flag: 'wx' });
      return true;
    } catch (e2) {
      if (e2.code === 'EEXIST') return false;
      throw e2;
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}

// Runs `fn` while holding `<file>.guard`, which only a start that found a stale lock takes: two of them must not both
// remove the lock and then each remove the other's new one. A guard left by a process that died is dropped after 10 s.
function guarded(file, fn, pause) {
  const guard = `${file}.guard`;
  for (let tries = 0; tries < 1000; tries++) {
    try {
      closeSync(openSync(guard, 'wx'));
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        if (Date.now() - statSync(guard).mtimeMs > 10_000) rmSync(guard, { force: true });
      } catch {
        // gone already
      }
      pause(10);
      continue;
    }
    try {
      return fn();
    } finally {
      rmSync(guard, { force: true });
    }
  }
  throw new Error(`could not take ${file}`);
}

/**
 * Takes `<toolDir>/<name>.lock` for this process and returns a function that gives it back, or throws `busy(held)` when
 * a running process holds it. A lock left by a process that is gone (killed, crashed) is taken over. It is also given back
 * when this process exits.
 */
export function takeLock(toolDir, name, { port, busy, pause = sleep }) {
  const file = join(toolDir, `${name}.lock`);
  mkdirSync(toolDir, { recursive: true });
  const text = JSON.stringify({ pid: process.pid, port, started: startTime(process.pid) }) + '\n';
  const release = () => {
    process.off('exit', release);
    if (readLock(file)?.pid === process.pid) rmSync(file, { force: true });
  };
  for (let tries = 0; tries < 3; tries++) {
    if (create(file, text)) {
      process.on('exit', release);
      return Object.assign(release, { file });
    }
    if (holds(readLock(file))) throw busy(readLock(file), file);
    // Stale: removed and replaced only after reading it again under the guard.
    const taken = guarded(
      file,
      () => {
        const again = readLock(file);
        if (holds(again)) throw busy(again, file);
        rmSync(file, { force: true });
        return create(file, text);
      },
      pause,
    );
    if (taken) {
      process.on('exit', release);
      return Object.assign(release, { file });
    }
  }
  throw new Error(`could not take ${file}`);
}

/** Takes the dev server's lock `<toolDir>/dev.lock`; returns its path (see updateLockPort). */
export function takeDevLock(toolDir, port, { pause } = {}) {
  return takeLock(toolDir, 'dev', {
    port,
    pause,
    busy: (held, file) =>
      new Error(
        `a dev server already runs for this deck (process ${held.pid}${held.port ? `, port ${held.port}` : ''}); one deck runs one dev server, so stop that one first (its working copy in ${toolDir} would be replaced). If no dev server runs, delete ${file}`,
      ),
  }).file;
}

/** Takes the lock of a build or an export's working copy (`name` is its folder, `app-build` or `app-export`). */
export function takeWorkLock(toolDir, name, what) {
  return takeLock(toolDir, name, {
    busy: (held, file) =>
      new Error(
        `${what} already runs for this deck (process ${held.pid}); two would replace each other's working copy in ${toolDir}, so wait for it to end. If none runs, delete ${file}`,
      ),
  });
}

/**
 * Whether nothing listens on `port` at `address` (undefined: every address). With `mayBeMissing` (the extra loopback
 * probes), an address this machine does not have (no IPv6) counts as free; for the address asked for it is an error.
 */
function freeAt(port, address, mayBeMissing = false) {
  return new Promise((done, fail) => {
    const s = createServer();
    s.once('error', (e) =>
      e.code === 'EADDRINUSE'
        ? done(false)
        : mayBeMissing && (e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL')
          ? done(true)
          : fail(e),
    );
    s.listen(port, address, () => s.close(() => done(true)));
  });
}

/**
 * Whether nothing listens on `port` (on `host`, or on any address). For every address (no host, `0.0.0.0` or `::`) the
 * loopback addresses are tried too: on macOS a server on 127.0.0.1 does not stop another one from listening on every
 * address, so that test alone would call a taken port free. Errors other than "in use" (no permission, an address this
 * machine does not have) are thrown.
 */
async function portFree(port, host) {
  if (!(await freeAt(port, host))) return false;
  if (host && host !== '0.0.0.0' && host !== '::') return true;
  for (const address of ['127.0.0.1', '::1'])
    if (!(await freeAt(port, address, true))) return false;
  return true;
}

/** The first free port after `port`, trying at most `tries` of them; undefined when none is. */
export async function nextFreePort(port, host, tries = 20) {
  for (let p = port + 1; p <= Math.min(port + tries, 65535); p++)
    if (await portFree(p, host)) return p;
  return undefined;
}

/**
 * The port the dev server listens on: `port` when it is free. When it is taken, the next free one if the port was not asked
 * for with --port (as Slidev does); with --port it throws, naming a free one to try.
 */
export async function choosePort(port, host, given) {
  if (await portFree(port, host)) return port;
  const next = await nextFreePort(port, host);
  if (next && !given) return next;
  throw new Error(
    `port ${port} is in use (another dev server?); ${next ? `try --port ${next}` : 'pick another one with --port'}`,
  );
}

/** Writes the port the dev server ended up on into its lock, so a second dev server on the deck names the right one. */
export function updateLockPort(file, port) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(
    tmp,
    JSON.stringify({ pid: process.pid, port, started: startTime(process.pid) }) + '\n',
  );
  renameSync(tmp, file); // replaced whole, so nobody reads it half written
}
