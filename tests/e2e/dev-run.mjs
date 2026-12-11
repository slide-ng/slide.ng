// Starts the dev server (`npm start`) for a test, and makes sure the server that answers is the one this test started:
// a port that is taken or a deck whose dev lock is held stops the test at once, instead of testing someone else's server.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { isInPlace } from '../../scripts/cli/app-root.mjs';
import { packageRoot } from '../../scripts/cli/package-root.mjs';
import { onInterrupt } from './cleanup.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The dev lock of a deck (scripts/cli/dev-lock.mjs): the server's process and port, or null. A deck inside the package shares
// the package's own `.slide-ng` (lockDirFor in scripts/cli/app-root.mjs).
export const lockOf = (deck) => {
  try {
    const dir = isInPlace(deck) ? packageRoot : dirname(deck);
    return JSON.parse(readFileSync(join(dir, '.slide-ng', 'dev.lock'), 'utf8'));
  } catch {
    return null;
  }
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
const groupOf = (pid) => {
  try {
    return Number(execFileSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return 0;
  }
};
const answers = (port, host) =>
  new Promise((done) => {
    const socket = connect({ port, host });
    socket.once('connect', () => (socket.destroy(), done(true)));
    socket.once('error', () => done(false));
  });
/** Whether something listens on `port` on this machine. */
export const portInUse = async (port) =>
  (await answers(port, '127.0.0.1')) || (await answers(port, '::1'));

/**
 * Starts the dev server of `deck` on `port`. Resolves when its dev lock names a process of the group started here, so
 * whatever answers on the port from then on is this server. Fails at once when the port is taken or the deck's dev
 * lock is held, and when the server ends before it has taken the lock.
 * Returns `{ child, port, output(), errors(), stop() }`; `stop()` ends the whole process group and waits for the port.
 */
export async function startDev({ port, deck, args = [], env = {}, lockWait = 60000 }) {
  const held = lockOf(deck);
  if (held?.pid && alive(held.pid))
    throw new Error(
      `a dev server already runs for ${deck} (process ${held.pid}, port ${held.port}); stop it first`,
    );
  if (await portInUse(port)) throw new Error(`port ${port} is in use; the test needs it free`);
  let child;
  const kill = () => {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      /* not started, or already gone */
    }
  };
  // Before the server exists, so a signal cannot come between the two.
  const forget = onInterrupt(kill);
  process.once('exit', kill);
  // detached = own process group, so the dev runner and everything it started can be stopped together.
  child = spawn('npm', ['start', '--', '--port', String(port), ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
    env: { ...process.env, SLIDES_FILE: deck, ...env },
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (err += d));
  const ended = () => child.exitCode !== null || child.signalCode !== null;
  const dev = {
    child,
    port,
    output: () => out,
    errors: () => err,
    async stop() {
      forget();
      kill();
      const until = Date.now() + 20000;
      for (;;) {
        let group = true;
        try {
          process.kill(-child.pid, 0);
        } catch {
          group = false;
        }
        if (!group && !(await portInUse(port))) return;
        if (Date.now() > until) throw new Error(`the dev server on port ${port} did not stop`);
        await sleep(100);
      }
    },
  };
  try {
    for (const started = Date.now(); ; await sleep(100)) {
      if (ended())
        throw new Error(
          `the dev server ended with ${child.exitCode ?? child.signalCode}: ${err.trim()}`,
        );
      const lock = lockOf(deck);
      if (lock?.port === port && groupOf(lock.pid) === child.pid) return dev;
      if (Date.now() - started > lockWait)
        throw new Error(
          `the dev server took no lock of its own in ${lockWait / 1000} s (lock: ${JSON.stringify(lock)})`,
        );
    }
  } catch (e) {
    forget();
    kill();
    throw e;
  }
}

/**
 * Waits until the dev server answers `url` with a good page (the first build is done). It fails when the server ends,
 * and when `budget` ms pass; a 503 (the page that says the slides are building) is waited out, not taken for an answer.
 */
export async function waitForDev(
  dev,
  url = `http://localhost:${dev.port}/`,
  { every = 1000, budget = 180000 } = {},
) {
  let last = 'no answer';
  for (const started = Date.now(); Date.now() - started < budget; await sleep(every)) {
    if (dev.child.exitCode !== null || dev.child.signalCode !== null)
      throw new Error(
        `the dev server ended with ${dev.child.exitCode ?? dev.child.signalCode}: ${dev.errors().trim()}`,
      );
    try {
      const res = await fetch(url);
      if (res.ok) return;
      last = `status ${res.status}`;
    } catch (e) {
      last = String(e.cause?.code ?? e.message);
    }
  }
  throw new Error(`the dev server did not start in ${budget / 1000} s (${url}: ${last})`);
}
