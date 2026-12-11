// @vitest-environment node
// Many logins sent at once: the limit on wrong passwords holds when their bodies arrive together.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig } from './config.mjs';
import { startServer } from './server.mjs';

const PASSWORD = 'the-right-password';
let started: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'slide-ng-burst-'));
  writeFileSync(join(root, 'slides.md'), '# One\n');
  const env = { SLIDE_NG_TOKEN: 'tok', SLIDE_NG_REMOTE: '1', SLIDE_NG_PASSWORD: PASSWORD };
  started = await startServer({ ...readConfig(env, root), port: 0 });
});
afterAll(() => {
  started.server.close();
  started.hub.close();
});

// Sends only the headers of a login; `send()` sends the body later and resolves with the status line's code.
function login(password: string) {
  const body = JSON.stringify({ password });
  const socket = connect(started.port);
  const status = new Promise<number>((resolve, reject) => {
    let data = '';
    socket.on('data', (chunk) => {
      data += chunk;
      const m = /^HTTP\/1\.1 (\d{3})/.exec(data);
      if (m) resolve(Number(m[1]));
    });
    socket.on('error', reject);
  });
  socket.write(
    `POST /__slide-ng/login HTTP/1.1\r\nHost: 127.0.0.1:${started.port}\r\n` +
      `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n`,
  );
  return { status, send: () => socket.write(body), close: () => socket.destroy() };
}

describe('POST /login', () => {
  it('compares no more wrong passwords than the limit, however the bodies arrive', async () => {
    const attempts = 12;
    const arrived = new Promise<void>((resolve) => {
      let seen = 0;
      started.server.on('request', () => ++seen === attempts && resolve());
    });
    const logins = Array.from({ length: attempts }, (_, i) =>
      login(i === attempts - 1 ? PASSWORD : `wrong-${i}`),
    );
    await arrived; // every request has its headers: all of them passed any check made before the body
    // The first five wrong ones lock the client; the others, with the right password among them, come after.
    logins.slice(0, 5).forEach((l) => l.send());
    const first = await Promise.all(logins.slice(0, 5).map((l) => l.status));
    logins.slice(5).forEach((l) => l.send());
    const rest = await Promise.all(logins.slice(5).map((l) => l.status));
    logins.forEach((l) => l.close());
    expect(first).toEqual([401, 401, 401, 401, 401]);
    expect(rest).toEqual(Array(attempts - 5).fill(429)); // the right password too: a locked client is not compared
  });
});
