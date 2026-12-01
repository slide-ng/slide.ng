import { TestBed } from '@angular/core/testing';
import { DevApi } from '../dev/dev-api';
import { DeckBrowser } from './deck-browser';
import { DeckBrowserLayer } from './deck-browser-layer';

const KEY = 'abc123';
const PORT = 4000;
const urls = (layer: any) =>
  layer.sections().flatMap((s: any) => s.tiles.map((t: any) => t.url as string));

describe('deck browser start page: a removed tile', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DevApi,
          useValue: { enabled: true, get: async () => null, send: async () => true },
        },
      ],
    });
  });

  it('comes back when the page is bookmarked again', () => {
    const layer = TestBed.createComponent(DeckBrowserLayer).componentInstance as any;
    const browser = TestBed.inject(DeckBrowser);
    const url = 'https://a.test/';
    browser.bookmarks.set([{ name: 'A', url }]);
    expect(urls(layer)).toEqual([url]);
    layer.removeTile(url);
    expect(layer.sections()).toEqual([]);
    browser.bookmarks.set([{ name: 'A', url }]);
    expect(urls(layer)).toEqual([url]);
  });

  it('comes back in Recent when the page is visited again', () => {
    const layer = TestBed.createComponent(DeckBrowserLayer).componentInstance as any;
    const browser = TestBed.inject(DeckBrowser);
    const url = 'https://a.test/';
    browser.visited.set([{ name: 'A', url }]);
    layer.removeTile(url);
    expect(layer.sections()).toEqual([]);
    browser.visited.set([{ name: 'A', url }]);
    expect(urls(layer)).toEqual([url]);
  });

  it('stays out of Shortcuts, the deck own list, which a removal cannot edit', () => {
    const layer = TestBed.createComponent(DeckBrowserLayer).componentInstance as any;
    const browser = TestBed.inject(DeckBrowser);
    const url = 'https://a.test/';
    (browser.config as any).tabs = [{ name: 'A', url }];
    expect(urls(layer)).toEqual([url]);
    layer.removeTile(url);
    expect(layer.sections()).toEqual([]);
  });
});

describe('deck browser address field: a local address and the proxy', () => {
  const local = 'http://localhost:3000/';
  const opened: string[] = [];
  const settle = () => new Promise((r) => setTimeout(r, 0));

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
  });

  // A page in a tab links to the local address (an `open` message): a tab shows it and the proxy refuses it.
  const pageOpens = async () => {
    const browser = TestBed.inject(DeckBrowser);
    browser.show();
    await settle();
    const frame = document.createElement('iframe');
    frame.className = 'deck-browser-frame';
    frame.dataset['tab'] = String(browser.activeId());
    frame.dataset['nav'] = String(browser.active()!.nav);
    document.body.appendChild(frame);
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { slideNgWeb: { type: 'open', url: local } },
        origin: `http://a.test.https.${KEY}.localhost:${PORT}`,
        source: frame.contentWindow,
      }),
    );
    await settle();
    frame.remove();
    return browser;
  };
  const submit = (layer: any, text: string) => {
    const input = document.createElement('input');
    input.value = text;
    layer.go(new Event('submit'), input);
  };

  it('an address the person typed is opened for the proxy even when a page sent them there first', async () => {
    const browser = await pageOpens();
    expect(opened).toEqual([]);
    const layer = TestBed.createComponent(DeckBrowserLayer).componentInstance as any;
    layer.edited = true; // the input event of the address field
    submit(layer, 'localhost:3000');
    await settle();
    expect(browser.active()!.url).toBe(local);
    expect(opened).toEqual([local]);
  });

  it('Enter on the address a page reported, without typing, is not a choice', async () => {
    await pageOpens();
    const layer = TestBed.createComponent(DeckBrowserLayer).componentInstance as any;
    submit(layer, local);
    await settle();
    expect(opened).toEqual([]);
  });

  it('control: the same address typed without a page having sent them there is opened', async () => {
    const browser = TestBed.inject(DeckBrowser);
    browser.show();
    await settle();
    const layer = TestBed.createComponent(DeckBrowserLayer).componentInstance as any;
    layer.edited = true;
    submit(layer, 'localhost:3000');
    await settle();
    expect(opened).toEqual([local]);
  });
});
