import { sandboxEnabled } from './browser.mjs';
import { installRequestFilter, requestFilter } from './request-filter.mjs';

const own = 'http://127.0.0.1:5000';
const table: Record<string, string[]> = {
  'cdn.example.com': ['93.184.216.34'],
  'sneaky.example.com': ['93.184.216.34', '127.0.0.1'],
  'intranet.example.com': ['10.0.0.7'],
};
const lookup = async (host: string) => {
  if (!table[host]) throw new Error('ENOTFOUND');
  return table[host].map((address) => ({ address }));
};

describe('requestFilter', () => {
  const allowed = requestFilter({ ownOrigin: own, lookup });
  it('lets the exporter own server, public hosts and inline data through', async () => {
    for (const url of [
      `${own}/slide/1`,
      'https://cdn.example.com/a.png',
      'https://8.8.8.8/x',
      'data:image/png;base64,AAAA',
      'blob:http://127.0.0.1:5000/abc',
      'about:blank',
    ])
      expect(await allowed(url), url).toBe(true);
  });
  it('blocks loopback, private, link-local and metadata addresses, also by name', async () => {
    for (const url of [
      'http://127.0.0.1:5432/',
      'http://127.0.0.1:5001/', // another port than ours is another service
      'http://localhost:3000/',
      'http://app.localhost/',
      'http://192.168.0.1/admin',
      'http://10.1.1.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
      'http://2130706433/',
      'http://printer.local/',
      'https://intranet.example.com/',
      'https://sneaky.example.com/', // one private answer is enough
      'ws://127.0.0.1:9229/',
    ])
      expect(await allowed(url), url).toBe(false);
  });
  it('blocks file: and ftp:', async () => {
    expect(await allowed('file:///etc/passwd')).toBe(false);
    expect(await allowed('ftp://x.test/a')).toBe(false);
  });
  it('allowLocal lets everything through', async () => {
    const open = requestFilter({ ownOrigin: own, allowLocal: true, lookup });
    expect(await open('http://169.254.169.254/')).toBe(true);
  });
});

describe('sandboxEnabled', () => {
  // The browser suites run with SLIDE_NG_NO_SANDBOX=1, so each case sets the variable itself instead of inheriting it.
  const before = process.env['SLIDE_NG_NO_SANDBOX'];
  afterEach(() => {
    if (before === undefined) delete process.env['SLIDE_NG_NO_SANDBOX'];
    else process.env['SLIDE_NG_NO_SANDBOX'] = before;
  });

  it('keeps the sandbox by default and drops it only on request', () => {
    delete process.env['SLIDE_NG_NO_SANDBOX'];
    expect(sandboxEnabled({})).toBe(true);
    expect(sandboxEnabled({ noSandbox: false })).toBe(true);
    expect(sandboxEnabled({ noSandbox: true })).toBe(false);
  });

  it('drops the sandbox when SLIDE_NG_NO_SANDBOX=1', () => {
    process.env['SLIDE_NG_NO_SANDBOX'] = '1';
    expect(sandboxEnabled({})).toBe(false);
    process.env['SLIDE_NG_NO_SANDBOX'] = '0';
    expect(sandboxEnabled({})).toBe(true);
  });
});

// A Playwright context that remembers the handlers, and requests that remember what was done with them.
const fakeContext = () => {
  const handlers: { route?: (r: unknown) => Promise<unknown>; socket?: (s: unknown) => unknown } =
    {};
  return {
    handlers,
    route: async (_pattern: unknown, handler: (r: unknown) => Promise<unknown>) => {
      handlers.route = handler;
    },
    routeWebSocket: async (_pattern: unknown, handler: (s: unknown) => unknown) => {
      handlers.socket = handler;
    },
  };
};
const fakeRoute = (url: string, fetched: unknown = { status: () => 302 }) => {
  const calls: string[] = [];
  const route = {
    request: () => ({ url: () => url }),
    continue: async () => void calls.push('continue'),
    abort: async (reason: string) => void calls.push(`abort ${reason}`),
    fetch: async (options: unknown) => {
      calls.push(`fetch ${JSON.stringify(options)}`);
      if (fetched instanceof Error) throw fetched;
      return fetched;
    },
    fulfill: async (options: { response: unknown }) => {
      calls.push(`fulfill ${options.response === fetched ? 'the answer' : 'something else'}`);
    },
  };
  return { route, calls };
};

describe('installRequestFilter', () => {
  const setup = async (warnings: string[] = []) => {
    const context = fakeContext();
    await installRequestFilter(context as never, { ownOrigin: own, lookup }, (m) =>
      warnings.push(m),
    );
    return context.handlers;
  };

  it('asks for a public address itself and gives its answer back without following a redirect', async () => {
    const { route: handler } = await setup();
    const { route, calls } = fakeRoute('https://cdn.example.com/a.png');
    await handler!(route);
    expect(calls).toEqual(['fetch {"maxRedirects":0}', 'fulfill the answer']);
  });
  it('lets the exporter own server answer for itself', async () => {
    const { route: handler } = await setup();
    const { route, calls } = fakeRoute(`${own}/slide/1`);
    await handler!(route);
    expect(calls).toEqual(['continue']);
  });
  it('blocks a local address and says so once, without asking it anything', async () => {
    const warnings: string[] = [];
    const { route: handler } = await setup(warnings);
    for (const url of ['http://127.0.0.1:5432/a', 'http://127.0.0.1:5432/b']) {
      const { route, calls } = fakeRoute(url);
      await handler!(route);
      expect(calls).toEqual(['abort blockedbyclient']);
    }
    expect(warnings).toHaveLength(1);
  });
  it('checks the address a redirect points to, because the browser asks for it as a new request', async () => {
    const { route: handler } = await setup();
    const hop = fakeRoute('http://169.254.169.254/latest/meta-data/');
    await handler!(hop.route);
    expect(hop.calls).toEqual(['abort blockedbyclient']);
  });
  it('fails a request that cannot be made instead of leaving it open', async () => {
    const { route: handler } = await setup();
    const { route, calls } = fakeRoute('https://cdn.example.com/a.png', new Error('ECONNRESET'));
    await handler!(route);
    expect(calls).toEqual(['fetch {"maxRedirects":0}', 'abort failed']);
  });
  it('blocks a WebSocket to a local address and passes one to a public host', async () => {
    const warnings: string[] = [];
    const { socket: handler } = await setup(warnings);
    const socket = (url: string) => {
      const calls: string[] = [];
      return {
        calls,
        url: () => url,
        close: () => void calls.push('close'),
        connectToServer: () => void calls.push('connect'),
      };
    };
    for (const [url, done] of [
      ['ws://127.0.0.1:9229/', 'close'],
      ['wss://intranet.example.com/', 'close'],
      ['wss://cdn.example.com/live', 'connect'],
      [`ws://127.0.0.1:5000/sync`, 'connect'], // the exporter's own server
    ] as const) {
      const s = socket(url);
      await handler!(s);
      expect(s.calls, url).toEqual([done]);
    }
    expect(warnings).toHaveLength(2);
  });
});
