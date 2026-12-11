import { TestBed } from '@angular/core/testing';
import { DevApi } from '../dev/dev-api';
import { DeckBrowser } from './deck-browser';

const KEY = 'abc123';
const PORT = 4000;
const A = 'https://a.test/';
const B = 'https://b.test/';
const C = 'https://c.test/';

// The origin a proxied page reports from (see the shim, scripts/dev/web-proxy-shim.js).
const origin = (url: string) => {
  const u = new URL(url);
  return `http://${u.hostname}.https.${KEY}.localhost:${PORT}`;
};

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('deck browser: a late message from the page that is being left', () => {
  const opened: string[] = [];
  let browser: DeckBrowser;
  let id: number;
  const frames: HTMLIFrameElement[] = [];

  // What the template does for a tab: one iframe per navigation, carrying the tab's navigation number.
  const showFrame = () => {
    const frame = document.createElement('iframe');
    frame.className = 'deck-browser-frame';
    frame.dataset['tab'] = String(id);
    frame.dataset['nav'] = String(browser.active()!.nav);
    document.body.appendChild(frame);
    frames.push(frame);
    return frame;
  };
  const said = (frame: HTMLIFrameElement | Window | null, url: string, title = '') =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { slideNgWeb: { type: 'state', url, title } },
        origin: origin(url),
        source: frame instanceof HTMLIFrameElement ? frame.contentWindow : frame,
      }),
    );

  beforeEach(async () => {
    opened.length = 0;
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DevApi,
          useValue: {
            enabled: true,
            get: async (path: string) => (path === '/web-proxy' ? { key: KEY, port: PORT } : null),
            send: async (_m: string, path: string, body: { url: string }) => {
              if (path === '/web-proxy/open') opened.push(body.url);
              return true;
            },
          },
        },
      ],
    });
    browser = TestBed.inject(DeckBrowser);
    browser.show();
    await settle();
    id = browser.activeId()!;
    browser.navigate(id, A);
    await settle();
  });
  afterEach(() => {
    for (const frame of frames.splice(0)) frame.remove();
  });

  it('Back while the page still loads: the address stays on the page that was asked for', async () => {
    const first = showFrame();
    said(first, A);
    browser.navigate(id, B);
    await settle();
    const second = showFrame();
    first.remove();
    said(second, B);
    browser.navigate(id, C);
    await settle();
    const third = showFrame();
    second.remove();
    said(third, C);
    expect(browser.active()!.history).toEqual([A, B, C]);

    browser.back();
    await settle();
    expect(browser.active()!.url).toBe(B);
    said(third, C); // C's `load` report: C's frame is still in the page, the tab no longer belongs to it
    expect(browser.active()!.url).toBe(B);
    const gone = third.contentWindow;
    const back = showFrame();
    third.remove();
    said(gone, C); // and after the frame is gone
    said(back, B);
    expect(browser.active()!.url).toBe(B);
    expect(browser.active()!.history).toEqual([A, B, C]);
    expect(browser.active()!.index).toBe(1);
  });

  it('typing an address while the page still loads: the history has no entry for the late page', async () => {
    const first = showFrame();
    said(first, A);
    browser.navigate(id, B);
    said(first, A); // A's late report (its `load`, a title change, a pushState), before the frame is replaced
    await settle();
    const second = showFrame();
    first.remove();
    said(second, B);
    expect(browser.active()!.url).toBe(B);
    expect(browser.active()!.history).toEqual([A, B]);
  });

  it('the same address before and after: a late report of the old page is not the new page', async () => {
    const first = showFrame();
    said(first, A);
    browser.navigate(id, B);
    await settle();
    const second = showFrame();
    first.remove();
    said(second, B);
    browser.navigate(id, A);
    await settle();
    said(second, B); // B is being left
    const third = showFrame();
    second.remove();
    said(third, A);
    expect(browser.active()!.history).toEqual([A, B, A]);
    expect(browser.active()!.index).toBe(2);
  });

  it('a page that navigates itself still adds its address to the history', async () => {
    const frame = showFrame();
    said(frame, A);
    said(frame, B);
    expect(browser.active()!.url).toBe(B);
    expect(browser.active()!.history).toEqual([A, B]);
  });
});

describe('deck browser: an IPv6 address through the proxy', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DevApi,
          useValue: {
            enabled: true,
            get: async (path: string) => (path === '/web-proxy' ? { key: KEY, port: PORT } : null),
            send: async () => true,
          },
        },
      ],
    });
  });

  it('shows the refusal panel, not a frame with an address the proxy cannot build', async () => {
    const browser = TestBed.inject(DeckBrowser);
    browser.show();
    await settle();
    browser.navigate(browser.activeId()!, 'http://[::1]:3000/');
    await settle();
    const tab = browser.active()!;
    expect(tab.framable).toBe(false);
    expect(tab.src).toBe('');
  });

  it('still loads a name or an IPv4 address through the proxy', async () => {
    const browser = TestBed.inject(DeckBrowser);
    browser.show();
    await settle();
    browser.navigate(browser.activeId()!, 'http://127.0.0.1:3000/');
    await settle();
    expect(browser.active()!.framable).toBe(true);
    expect(browser.active()!.src).toBe(`http://127.0.0.1.http-3000.${KEY}.localhost:${PORT}/`);
  });
});
