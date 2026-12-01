import { loadPrintPage, printUrl } from './page.mjs';

// A page that, like Chromium, only reloads when the address differs before the # (or comes from about:blank).
const fakePage = () => {
  const state = { url: 'about:blank', loads: 0 };
  const noop = async () => undefined;
  const page = {
    state,
    emulateMedia: noop,
    goto: async (url: string) => {
      const same = state.url !== 'about:blank' && state.url.split('#')[0] === url.split('#')[0];
      if (!same && url !== 'about:blank') state.loads++;
      state.url = url;
    },
    locator: () => ({ waitFor: noop }),
    waitForFunction: noop,
    evaluate: noop,
    frames: () => [],
    addStyleTag: noop,
    waitForTimeout: noop,
  };
  return page;
};

describe('loadPrintPage', () => {
  it('loads every batch as a new document, also when only the part after the # differs', async () => {
    const page = fakePage();
    const origin = 'http://127.0.0.1:4000';
    for (const range of ['1', '2', '3']) {
      const url = printUrl({
        origin,
        routerMode: 'hash',
        query: `print=true&range=${range}`,
      });
      await loadPrintPage(page, {
        url,
        dark: false,
        timeout: 1000,
        waitUntil: 'load',
        wait: 0,
        warn: () => {},
      });
      expect(page.state.url).toBe(url);
    }
    expect(page.state.loads).toBe(3);
  });
});
