// @vitest-environment node
// The WebSocket upgrade handler answers a refusal for any request and never lets a socket error escape.
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig } from './config.mjs';
import { startServer } from './server.mjs';

let started: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'slide-ng-upgrade-'));
  writeFileSync(join(root, 'slides.md'), '# One\n');
  started = await startServer({ ...readConfig({ SLIDE_NG_TOKEN: 'tok' }, root), port: 0 });
});
afterAll(() => {
  started.server.close();
  started.hub.close();
});

// A socket that records what is written to it, and throws on an 'error' nobody listens to, as a real one does.
function fakeSocket() {
  const socket = new EventEmitter() as EventEmitter & { written: string; end: (t: string) => void };
  socket.written = '';
  socket.end = (text) => void (socket.written += text);
  return socket;
}
const upgrade = (url: string, headers: Record<string, string> = {}) => {
  const socket = fakeSocket();
  const req = { url, headers: { host: `127.0.0.1:${started.port}`, ...headers } };
  started.server.emit('upgrade', req, socket, Buffer.alloc(0));
  return socket;
};

describe('WebSocket upgrade refusals', () => {
  it('answers a request-target that is not a URL instead of throwing', () => {
    for (const url of ['//[', 'http://[', '//%']) {
      const socket = upgrade(url);
      expect(socket.written, url).toContain('404');
    }
  });
  it('keeps an error listener on a refused socket, so a client reset is not fatal', () => {
    for (const [url, headers] of [
      ['/__slide-ng/ws?token=wrong', {}],
      ['/__slide-ng/ws?token=tok', { host: 'evil.example' }],
      ['/elsewhere', {}],
    ] as const) {
      const socket = upgrade(url, headers);
      expect(socket.written, url).toMatch(/^HTTP\/1\.1 4\d\d /);
      expect(() => socket.emit('error', new Error('read ECONNRESET')), url).not.toThrow();
    }
  });
});
