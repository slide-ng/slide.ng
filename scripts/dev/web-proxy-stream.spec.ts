// @vitest-environment node
// The proxy's time limit is for a silent upstream, not for the whole answer: a stream that keeps sending is not cut.
import { request } from 'node:http';
import { createWebProxy } from './web-proxy.mjs';

const IDLE = 150;
let proxy: ReturnType<typeof createWebProxy>;
afterEach(() => proxy?.server.close());

// An upstream whose body is written by `feed`; like a real fetch, its body fails when the request's signal aborts.
const upstream = (feed: (c: ReadableStreamDefaultController<Uint8Array>) => void) =>
  (async (_url: string, init: { signal: AbortSignal }) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          init.signal.addEventListener('abort', () => c.error(init.signal.reason));
          feed(c);
        },
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    )) as never;

async function ask(feed: Parameters<typeof upstream>[0]) {
  proxy = createWebProxy({ idleMs: IDLE, fetch: upstream(feed) });
  const port = await proxy.listen();
  await proxy.allow('http://localhost:9');
  return new Promise<{ text: string; complete: boolean }>((resolve) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: '/',
        headers: { host: `localhost.http-9.${proxy.key}.localhost:${port}` },
      },
      (res) => {
        let text = '';
        res.on('data', (d) => (text += d));
        res.on('end', () => resolve({ text, complete: true }));
        res.on('error', () => resolve({ text, complete: false }));
        res.on('close', () => resolve({ text, complete: res.complete }));
      },
    );
    req.on('error', () => resolve({ text: '', complete: false }));
    req.end();
  });
}

describe('web proxy time limit', () => {
  it('cuts an answer that goes silent', async () => {
    const result = await ask((c) => {
      c.enqueue(new TextEncoder().encode('first\n')); // and then nothing, and the body never ends
    });
    expect(result.text).toBe('first\n');
    expect(result.complete).toBe(false);
  });
  it('does not cut a stream that keeps sending, however long it runs', async () => {
    const result = await ask((c) => {
      let n = 0;
      const timer = setInterval(() => {
        c.enqueue(new TextEncoder().encode(`event ${++n}\n`));
        if (n === 8) {
          clearInterval(timer);
          c.close();
        }
      }, IDLE / 3); // 8 events take longer than the limit, but no gap does
    });
    expect(result.complete).toBe(true);
    expect(result.text.split('\n').filter(Boolean)).toHaveLength(8);
  });
});
