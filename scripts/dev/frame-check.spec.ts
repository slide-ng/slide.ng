import { describe, expect, it, vi } from 'vitest';
import { checkFraming, framingAllowed } from './frame-check.mjs';

const page = 'http://localhost:4230';
const h = (init: Record<string, string>) => new Headers(init);

describe('framingAllowed', () => {
  it('allows a site with no framing headers', () => {
    expect(framingAllowed(h({}), page)).toBe(true);
  });
  it('refuses X-Frame-Options DENY and SAMEORIGIN', () => {
    expect(framingAllowed(h({ 'x-frame-options': 'DENY' }), page)).toBe(false);
    expect(framingAllowed(h({ 'x-frame-options': 'sameorigin' }), page)).toBe(false);
  });
  it('follows frame-ancestors over X-Frame-Options', () => {
    const csp = { 'x-frame-options': 'DENY', 'content-security-policy': 'frame-ancestors *' };
    expect(framingAllowed(h(csp), page)).toBe(true);
  });
  it("refuses 'none', 'self' and other origins, and takes a matching source", () => {
    const ancestors = (v: string) =>
      h({ 'content-security-policy': `default-src 'self'; frame-ancestors ${v}` });
    expect(framingAllowed(ancestors("'none'"), page)).toBe(false);
    expect(framingAllowed(ancestors("'self' https://a.dev"), page)).toBe(false);
    expect(framingAllowed(ancestors('http://localhost:4230'), page)).toBe(true);
    expect(framingAllowed(ancestors('localhost:*'), page)).toBe(true);
    expect(framingAllowed(ancestors('http:'), page)).toBe(true);
    expect(framingAllowed(ancestors('https://*.example.com'), 'https://deck.example.com')).toBe(
      true,
    );
  });
  it('needs every policy to allow it', () => {
    const two = h({ 'content-security-policy': "frame-ancestors *, frame-ancestors 'none'" });
    expect(framingAllowed(two, page)).toBe(false);
  });
});

describe('checkFraming', () => {
  // Names resolve as the test says, never through the network.
  const resolve = (async (host: string) => [
    {
      address: /^[\d.]+$|:/.test(host)
        ? host
        : host === 'rebind.dev'
          ? '127.0.0.1'
          : '93.184.216.34',
      family: 4,
    },
  ]) as never;
  const using = (fetch: unknown) => ({ fetch: fetch as never, resolve });
  it('reads the headers of the answer, and is null for other schemes or a failed request', async () => {
    const get = vi.fn(async () => new Response('', { headers: { 'x-frame-options': 'DENY' } }));
    expect(await checkFraming('https://refuses.example/', page, using(get))).toBe(false);
    expect(await checkFraming('file:///etc/passwd', page, using(get))).toBeNull();
    const down = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await checkFraming('https://down.example/', page, using(down))).toBeNull();
  });
  it('asks once per address for a while', async () => {
    const get = vi.fn(async () => new Response(''));
    await checkFraming('https://cached.example/', page, using(get));
    await checkFraming('https://cached.example/', page, using(get));
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('does not request an address on this computer or network, and answers null for all of them', async () => {
    const get = vi.fn(async () => new Response(''));
    for (const address of [
      'http://127.0.0.1:8080/admin/delete?x=1',
      'http://localhost:3000/',
      'http://[::1]:3000/',
      'http://169.254.169.254/latest/meta-data/',
      'http://192.168.1.1/',
      'http://rebind.dev/',
    ])
      expect(await checkFraming(address, page, using(get)), address).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
  it('checks every redirect too, and gives the framing headers of the page it ends on', async () => {
    const hops: Record<string, Response> = {
      'https://short.example/': new Response(null, {
        status: 302,
        headers: { location: 'https://target.example/page' },
      }),
      'https://target.example/page': new Response('', { headers: { 'x-frame-options': 'DENY' } }),
      'https://sneaky.example/': new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1:9/inside' },
      }),
    };
    const get = vi.fn(async (url: string) => hops[url]);
    expect(await checkFraming('https://short.example/', page, using(get))).toBe(false);
    expect(await checkFraming('https://sneaky.example/', page, using(get))).toBeNull();
    expect(get.mock.calls.map((c) => c[0])).toEqual([
      'https://short.example/',
      'https://target.example/page',
      'https://sneaky.example/',
    ]);
  });
  it('gives up on a redirect loop', async () => {
    const get = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: 'https://loop.example/' } }),
    );
    expect(await checkFraming('https://loop.example/', page, using(get))).toBeNull();
    expect(get.mock.calls.length).toBeLessThanOrEqual(6);
  });
});
