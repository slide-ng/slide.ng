import { describe, expect, it } from 'vitest';
import { proxy, rewriteHtml } from '../../docs/browser-proxy/browser-proxy.js';

const target = new URL('https://example.com/dir/page');
const through = (u: URL | null) => `https://p.dev/${u ? `?url=${encodeURIComponent(u.href)}` : ''}`;
const rewrite = (body: string) =>
  rewriteHtml(`<html><head></head><body>${body}</body></html>`, target, through);

describe('the proxy rewrite of attributes', () => {
  it('sends a form with an unquoted action through the proxy', () => {
    const out = rewrite('<form action=/search method=get><input name=q></form>');
    expect(out).toContain('action="https://p.dev/"');
    expect(out).not.toContain('action=/search');
  });
  it('sends an unquoted link and iframe through the proxy', () => {
    const out = rewrite('<a href=/next>n</a><iframe src=/inner></iframe>');
    const to = (path: string) => encodeURIComponent(`https://example.com${path}`);
    expect(out).toContain(`href="https://p.dev/?url=${to('/next')}"`);
    expect(out).toContain(`src="https://p.dev/?url=${to('/inner')}"`);
  });
  it('keeps an = inside an unquoted address', () => {
    const out = rewrite('<a href=/s?q=1&x=2>n</a>');
    expect(out).toContain(
      `href="https://p.dev/?url=${encodeURIComponent('https://example.com/s?q=1&x=2')}"`,
    );
  });
  it('rewrites a tag that has a > inside a quoted attribute', () => {
    const out = rewrite('<form title="a>b" action="/s" method="get"><input name=q></form>');
    expect(out).toContain('action="https://p.dev/"');
    expect(out).toContain('title="a>b"');
    expect(out).toContain('name="__slide_ng_url"');
  });
  it('does not let a > in a quoted link keep the link from being rewritten', () => {
    const out = rewrite('<a title=">" href="/x">x</a>');
    expect(out).toContain('href="https://p.dev/?url=');
  });
});

describe('the proxy and the page encoding', () => {
  const fetchOf = (bytes: Buffer, type = 'text/html') =>
    (async () =>
      new Response(new Uint8Array(bytes), {
        headers: { 'content-type': type },
      })) as unknown as typeof fetch;
  const ask = (bytes: Buffer, type?: string) =>
    proxy(new Request('https://p.dev/?url=https%3A%2F%2Fexample.com%2F'), {
      fetch: fetchOf(bytes, type),
    }).then((res) => res.text());
  it('reads the charset of a <meta> when the header names none', async () => {
    const page = '<html><head><meta charset="iso-8859-1"><title>caf\xe9</title></head></html>';
    expect(await ask(Buffer.from(page, 'latin1'))).toContain('<title>café</title>');
  });
  it('reads the charset of an http-equiv meta', async () => {
    const page =
      '<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><title>\x93x\x94</title></head></html>';
    expect(await ask(Buffer.from(page, 'latin1'))).toContain('<title>“x”</title>');
  });
  it('falls back to windows-1252 when nothing names a charset and the bytes are not UTF-8', async () => {
    expect(await ask(Buffer.from('<html><title>caf\xe9</title></html>', 'latin1'))).toContain(
      '<title>café</title>',
    );
  });
  it('keeps UTF-8 pages without any declaration', async () => {
    expect(await ask(Buffer.from('<html><title>café</title></html>', 'utf8'))).toContain(
      '<title>café</title>',
    );
  });
  it('lets the header win over the meta', async () => {
    const page = '<html><head><meta charset="iso-8859-1"><title>café</title></head></html>';
    expect(await ask(Buffer.from(page, 'utf8'), 'text/html; charset=utf-8')).toContain(
      '<title>café</title>',
    );
  });
});
