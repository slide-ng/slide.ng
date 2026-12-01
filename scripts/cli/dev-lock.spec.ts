// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  choosePort,
  nextFreePort,
  takeDevLock,
  takeWorkLock,
  updateLockPort,
} from './dev-lock.mjs';

const toolDir = () => join(mkdtempSync(join(tmpdir(), 'devlock-')), '.slide-ng');

describe('takeDevLock', () => {
  it('refuses while another running dev server holds the lock, and names it', () => {
    const dir = toolDir();
    takeDevLock(dir, 4230);
    expect(JSON.parse(readFileSync(join(dir, 'dev.lock'), 'utf8')).pid).toBe(process.pid);
    writeFileSync(join(dir, 'dev.lock'), JSON.stringify({ pid: process.ppid, port: 4231 }));
    expect(() => takeDevLock(dir, 4232)).toThrow(/already runs for this deck .*port 4231/);
  });
  it('takes over the lock of a dev server that is gone', () => {
    const dir = toolDir();
    const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], {
      encoding: 'utf8',
    });
    takeDevLock(dir, 4230);
    writeFileSync(join(dir, 'dev.lock'), JSON.stringify({ pid: +gone.stdout.trim(), port: 1 }));
    expect(() => takeDevLock(dir, 4233)).not.toThrow();
    expect(existsSync(join(dir, 'dev.lock'))).toBe(true);
  });
});

const deadPid = () =>
  +spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).stdout;

describe('takeDevLock taken over', () => {
  it('waits for the start that is replacing a stale lock, and then sees its lock', () => {
    const dir = toolDir();
    const file = takeDevLock(dir, 4230);
    writeFileSync(file, JSON.stringify({ pid: deadPid(), port: 1 }));
    writeFileSync(`${file}.guard`, ''); // another start is replacing the stale lock right now
    let waited = 0;
    expect(() =>
      takeDevLock(dir, 4233, {
        pause: () => {
          if (waited++) throw new Error('waited twice');
          // that start finishes: its lock is in place, its guard is gone
          writeFileSync(file, JSON.stringify({ pid: process.ppid, port: 4234 }));
          rmSync(`${file}.guard`);
        },
      }),
    ).toThrow(/already runs for this deck .*port 4234/);
    expect(JSON.parse(readFileSync(file, 'utf8')).pid).toBe(process.ppid);
    expect(waited).toBe(1);
  });
  it('never lets two starts hold a stale lock', async () => {
    const lock = join(process.cwd(), 'scripts/cli/dev-lock.mjs');
    const script = `
      const { takeDevLock } = await import(${JSON.stringify(lock)});
      while (Date.now() < +process.argv[2]) {}
      try { takeDevLock(process.argv[1], 1); console.log('TOOK'); } catch { console.log('REFUSED'); }
      setInterval(() => {}, 1000);`;
    for (let round = 0; round < 3; round++) {
      const dir = toolDir();
      const file = takeDevLock(dir, 1);
      writeFileSync(file, JSON.stringify({ pid: deadPid(), port: 1 }));
      const at = String(Date.now() + 800);
      const children = Array.from({ length: 4 }, () =>
        spawn(process.execPath, ['--input-type=module', '-e', script, dir, at], {
          stdio: ['ignore', 'pipe', 'inherit'],
        }),
      );
      const answers = await Promise.all(
        children.map(
          (c) =>
            new Promise<string>((done) => c.stdout!.once('data', (d) => done(String(d).trim()))),
        ),
      );
      children.forEach((c) => c.kill());
      expect(answers.filter((a) => a === 'TOOK')).toHaveLength(1);
    }
  });
  it.skipIf(!existsSync('/proc/self/stat'))(
    'takes over when the recorded pid belongs to another program now',
    () => {
      const dir = toolDir();
      const file = takeDevLock(dir, 4230);
      const other = spawn('sleep', ['30']);
      try {
        writeFileSync(file, JSON.stringify({ pid: other.pid, port: 4231, started: '1' }));
        expect(() => takeDevLock(dir, 4232)).not.toThrow();
        expect(JSON.parse(readFileSync(file, 'utf8')).pid).toBe(process.pid);
      } finally {
        other.kill();
      }
    },
  );
  it('names the lock file to delete when it refuses', () => {
    const dir = toolDir();
    const file = takeDevLock(dir, 4230);
    writeFileSync(file, JSON.stringify({ pid: process.ppid, port: 4231 }));
    expect(() => takeDevLock(dir, 4232)).toThrow(`delete ${file}`);
  });
});

describe('takeWorkLock', () => {
  it('lets one build hold a working copy at a time, and the next one after it is given back', () => {
    const dir = toolDir();
    const release = takeWorkLock(dir, 'app-build', 'a build');
    writeFileSync(release.file, JSON.stringify({ pid: process.ppid }));
    expect(() => takeWorkLock(dir, 'app-build', 'a build')).toThrow(/a build already runs/);
    takeWorkLock(dir, 'app-export', 'an export')(); // another working copy is free
    writeFileSync(release.file, JSON.stringify({ pid: process.pid }));
    release();
    expect(existsSync(release.file)).toBe(false);
    expect(() => takeWorkLock(dir, 'app-build', 'a build')).not.toThrow();
  });
  it('does not take the dev server lock', () => {
    const dir = toolDir();
    takeDevLock(dir, 4230);
    expect(() => takeWorkLock(dir, 'app-build', 'a build')).not.toThrow();
  });
});

const listen = async () => {
  const server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { server, port: (server.address() as { port: number }).port };
};

describe('choosePort', () => {
  it('keeps a free port', async () => {
    const { server, port } = await listen();
    server.close();
    await new Promise((r) => setTimeout(r, 50));
    await expect(choosePort(port, undefined, true)).resolves.toBe(port);
    await expect(choosePort(port, undefined, false)).resolves.toBe(port);
  });
  it('moves the default port to the next free one', async () => {
    const { server, port } = await listen();
    const chosen = await choosePort(port, undefined, false);
    expect(chosen).toBeGreaterThan(port);
    expect(chosen).toBe(await nextFreePort(port));
    server.close();
  });
  it('sees a server that listens on the IPv6 loopback only', async () => {
    const server = createServer();
    // a machine without IPv6 cannot hold such a server: nothing to check there
    const bound = await new Promise<boolean>((r) => {
      server.once('error', () => r(false));
      server.listen(0, '::1', () => r(true));
    });
    if (!bound) return;
    const port = (server.address() as { port: number }).port;
    await expect(choosePort(port, undefined, false)).resolves.toBeGreaterThan(port);
    server.close();
  });
  it('refuses a taken --port and names a free one', async () => {
    const { server, port } = await listen();
    const next = await nextFreePort(port);
    await expect(choosePort(port, undefined, true)).rejects.toThrow(
      `port ${port} is in use (another dev server?); try --port ${next}`,
    );
    server.close();
  });
});

describe('choosePort with a host', () => {
  it('counts a port taken on 127.0.0.1 as taken for 0.0.0.0 too', async () => {
    const { server, port } = await listen();
    await expect(choosePort(port, '0.0.0.0', true)).rejects.toThrow(`port ${port} is in use`);
    server.close();
  });
  it('refuses an address this machine does not have', async () => {
    await expect(choosePort(4230, '203.0.113.7', true)).rejects.toThrow(/EADDRNOTAVAIL/);
  });
});

describe('updateLockPort', () => {
  it('writes the port the server ended up on', () => {
    const dir = toolDir();
    const file = takeDevLock(dir, 4230);
    updateLockPort(file, 4231);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ pid: process.pid, port: 4231 });
  });
});
