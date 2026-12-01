// @vitest-environment node
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const running = (pid: number) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    // a zombie that nothing has collected yet is gone too
    return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return true;
  }
};

const until = async (done: () => boolean, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end && !done();)
    await new Promise((r) => setTimeout(r, 50));
  return done();
};

// A launcher that starts a child with parent-watch, prints the child's pid and then waits.
const launch = (env: Record<string, string> = {}) => {
  const watch = join(process.cwd(), 'scripts/cli/parent-watch.mjs');
  const script = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['--import', ${JSON.stringify(watch)}, '-e', 'setInterval(() => {}, 1000)'], {
      env: { ...process.env, SLIDE_NG_PARENT_PID: String(process.pid), ...${JSON.stringify(env)} }, stdio: 'ignore', detached: ${Boolean(env['SLIDE_NG_OWN_GROUP'])} });
    console.log(child.pid);
    setInterval(() => {}, 1000);`;
  const launcher = spawn(process.execPath, ['-e', script], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return new Promise<{ launcher: typeof launcher; child: number }>((done) =>
    launcher.stdout.once('data', (d) => done({ launcher, child: +String(d).trim() })),
  );
};

describe('parent-watch', () => {
  it('ends the child when the process that started it is killed', async () => {
    const { launcher, child } = await launch();
    expect(running(child)).toBe(true);
    launcher.kill('SIGKILL');
    try {
      expect(await until(() => !running(child))).toBe(true);
    } finally {
      if (running(child)) process.kill(child, 'SIGKILL');
    }
  });
  it('ends a child that leads its own process group', async () => {
    const { launcher, child } = await launch({ SLIDE_NG_OWN_GROUP: '1' });
    launcher.kill('SIGKILL');
    try {
      expect(await until(() => !running(child))).toBe(true);
    } finally {
      if (running(child)) process.kill(child, 'SIGKILL');
    }
  });
});
