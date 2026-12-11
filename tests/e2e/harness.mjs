// Checks of the test harness itself, which needs no browser: the static server (loopback only, no files from outside,
// a missing file is a 404), the wait for a dev server, the refusal to test another process's dev server, and the clean-up
// when a run is interrupted (the dev server group is stopped, the generated files of the normal deck are put back).
// Part of `npm run test:e2e` (run.mjs); `node tests/e2e/harness.mjs` runs it alone.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reporter, serve } from './browser.mjs';
import { restore } from './deck.mjs';
import { startDev, waitForDev } from './dev-run.mjs';

const here = (name) => pathToFileURL(fileURLToPath(new URL(name, import.meta.url))).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, ms = 30000) => {
  for (const started = Date.now(); Date.now() - started < ms; await sleep(50))
    if (await check()) return true;
  return false;
};
const freePort = () =>
  new Promise((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });
const rejection = (promise) =>
  promise.then(
    () => '',
    (e) => e.message,
  );
const get = (port, path) =>
  new Promise((done, fail) => {
    http
      .get({ host: '127.0.0.1', port, path }, (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => done({ status: res.statusCode, body }));
      })
      .on('error', fail);
  });
const groupGone = (pid) => {
  try {
    process.kill(-pid, 0);
    return false;
  } catch {
    return true;
  }
};

async function staticServer(t, dir) {
  mkdirSync(join(dir, 'site'));
  writeFileSync(join(dir, 'site', 'index.html'), '<p>index</p>');
  writeFileSync(join(dir, 'site', 'app.js'), 'app');
  writeFileSync(join(dir, 'secret.txt'), 'secret');
  const { server, port } = await serve(join(dir, 'site'));
  t.ok('serve: listens on this machine only', server.address().address === '127.0.0.1');
  t.ok('serve: a file is served', (await get(port, '/app.js')).body === 'app');
  t.ok(
    'serve: a route of the app (no file name extension) is index.html',
    (await get(port, '/presenter/2')).body === '<p>index</p>',
  );
  t.ok('serve: a file that is not there is a 404', (await get(port, '/logo.png')).status === 404);
  t.ok(
    'serve: a path with .. does not leave the folder',
    (await get(port, '/../secret.txt')).status === 404 &&
      (await get(port, '/%2e%2e/secret.txt')).status === 404,
  );
  server.close();
}

async function waiting(t) {
  let answers = 0;
  const site = http.createServer((_req, res) => {
    res.statusCode = ++answers > 3 ? 200 : 503;
    res.end();
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${site.address().port}/`;
  const child = { exitCode: null, signalCode: null };
  const dev = { child, port: 0, errors: () => 'boom' };
  const quick = { every: 20, budget: 5000 };
  await waitForDev(dev, url, quick);
  t.ok('waitForDev: a 503 is waited out, not taken for an answer', answers === 4, String(answers));
  answers = -1e9;
  const spent = await rejection(waitForDev(dev, url, { every: 20, budget: 200 }));
  t.ok(
    'waitForDev: a server that never answers well is an error',
    /did not start in 0.2 s .*status 503/.test(spent),
    spent,
  );
  child.exitCode = 1;
  const ended = await rejection(waitForDev(dev, url, quick));
  t.ok(
    'waitForDev: a server that ended is an error at once',
    /ended with 1: boom/.test(ended),
    ended,
  );
  site.close();
}

// A stand-in for `npm start`: it takes the dev lock named in STUB_LOCK like the dev server does, and then only waits.
function stubNpm(dir) {
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'npm'),
    `#!/bin/sh\nprintf '{"pid":%s,"port":%s}' "\${STUB_PID:-$$}" "$4" > "$STUB_LOCK"\nexec sleep 300\n`,
    { mode: 0o755 },
  );
  return bin;
}

// With the stand-in on the path, only startDev's own checks can refuse: the stand-in would take the port and the lock.
async function refusing(t, dir, bin) {
  const deck = join(dir, 'deck', 'slides.md');
  const lock = join(dir, 'deck', '.slide-ng', 'dev.lock');
  mkdirSync(join(dir, 'deck', '.slide-ng'), { recursive: true });
  writeFileSync(deck, '# One\n');
  const env = { STUB_LOCK: lock };
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    const taken = createServer();
    await new Promise((r) => taken.listen(0, '127.0.0.1', r));
    const port = taken.address().port;
    const started = await startDev({ port, deck, env }).then(
      (dev) => dev,
      (e) => e.message,
    );
    t.ok(
      'startDev: a port that is taken is refused',
      /is in use/.test(started),
      typeof started === 'string' ? started : 'it started',
    );
    if (typeof started !== 'string') await started.stop();
    taken.close();
    writeFileSync(lock, JSON.stringify({ pid: process.pid, port: 1 }));
    const second = await startDev({ port: await freePort(), deck, env }).then(
      (dev) => dev,
      (e) => e.message,
    );
    t.ok(
      'startDev: a deck whose dev lock is held is refused',
      /already runs/.test(second),
      typeof second === 'string' ? second : 'it started',
    );
    if (typeof second !== 'string') await second.stop();
    rmSync(lock, { force: true });
    // A lock of a process that is not in the group started here: whoever answers is not this test's server.
    const foreign = await startDev({
      port: await freePort(),
      deck,
      env: { ...env, STUB_PID: String(process.pid) },
      lockWait: 500,
    }).then(
      (dev) => dev,
      (e) => e.message,
    );
    t.ok(
      'startDev: a dev lock of another process is not taken for its own',
      /no lock of its own/.test(foreign),
      typeof foreign === 'string' ? foreign : 'it started',
    );
    if (typeof foreign !== 'string') await foreign.stop();
    rmSync(lock, { force: true });
  } finally {
    process.env.PATH = path;
  }
}

async function interrupted(t, dir, bin) {
  const deck = join(dir, 'stub', 'slides.md');
  mkdirSync(join(dir, 'stub', '.slide-ng'), { recursive: true });
  const port = await freePort();
  const lock = join(dir, 'stub', '.slide-ng', 'dev.lock');
  const script = join(dir, 'run-dev.mjs');
  writeFileSync(
    script,
    `import { startDev, waitForDev } from '${here('dev-run.mjs')}';\n` +
      `const dev = await startDev({ port: ${port}, deck: ${JSON.stringify(deck)} });\n` +
      `await waitForDev(dev);\n`,
  );
  const run = spawn(process.execPath, [script], {
    stdio: 'ignore',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STUB_LOCK: lock },
  });
  const exited = new Promise((r) => run.once('exit', (code, signal) => r({ code, signal })));
  const started = await until(() => existsSync(lock));
  const pid = started ? JSON.parse(readFileSync(lock, 'utf8')).pid : 0;
  run.kill('SIGTERM');
  const { code } = await exited;
  const gone = started && (await until(() => groupGone(pid), 10000));
  t.ok('a signal ends the test run', code === 143, String(code));
  t.ok('a signal stops the dev server that the run started', gone);
  if (started && !gone) process.kill(-pid, 'SIGKILL');
}

// A run that is interrupted while it builds a test deck puts the normal deck back.
async function interruptedBuild(t, dir) {
  restore();
  const index = 'src/slides/generated/index.ts';
  const normal = readFileSync(index, 'utf8');
  const script = join(dir, 'build.mjs');
  writeFileSync(
    script,
    `import { buildDecks } from '${here('deck.mjs')}';\n` +
      `await buildDecks([['harness', 'tests/e2e/phase4/slides.md']]);\n`,
  );
  const build = spawn(process.execPath, [script], {
    stdio: 'ignore',
    env: { ...process.env, SKIP_BUILD: '' },
  });
  const exited = new Promise((r) => build.once('exit', (code) => r(code)));
  const changed = await until(() => readFileSync(index, 'utf8') !== normal);
  build.kill('SIGTERM');
  const code = await exited;
  rmSync('dist/harness', { recursive: true, force: true });
  t.ok('a build was running with the test deck', changed);
  t.ok('interrupted: the run ends', code === 143, String(code));
  t.ok(
    'interrupted: the generated files are those of the normal deck',
    readFileSync(index, 'utf8') === normal,
  );
}

export async function run(t) {
  console.log('\n== harness');
  const dir = mkdtempSync(join(tmpdir(), 'slide-ng-harness-'));
  try {
    await staticServer(t, dir);
    await waiting(t);
    const bin = stubNpm(dir);
    await refusing(t, dir, bin);
    await interrupted(t, dir, bin);
    await interruptedBuild(t, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t = reporter();
  await run(t);
  process.exit(t.done());
}
