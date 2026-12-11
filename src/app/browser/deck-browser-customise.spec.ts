import { TestBed } from '@angular/core/testing';
import { DevApi } from '../dev/dev-api';
import { DeckBrowser } from './deck-browser';
import { DeckBrowserCustomise } from './deck-browser-customise';

const cities: Record<
  string,
  { name: string; country_code: string; latitude: number; longitude: number }
> = {
  Paris: { name: 'Paris', country_code: 'FR', latitude: 48.85, longitude: 2.35 },
  Rome: { name: 'Rome', country_code: 'IT', latitude: 41.89, longitude: 12.5 },
};

describe('deck browser customise: the weather place', () => {
  const realFetch = globalThis.fetch;
  const geo: { ok?: (p: unknown) => void } = {};
  let held: Record<string, (answer: unknown) => void> = {};
  const settle = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    localStorage.clear();
    held = {};
    geo.ok = undefined;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DevApi,
          useValue: { enabled: true, get: async () => null, send: async () => true },
        },
      ],
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (ok: (p: unknown) => void) => (geo.ok = ok) },
    });
    // A geocoding answer waits until the test releases it; the reverse lookup finds nothing ("My location").
    globalThis.fetch = ((url: string) => {
      const asked = new URL(String(url));
      if (!asked.hostname.includes('geocoding-api')) return Promise.resolve({ ok: false });
      const city = asked.searchParams.get('name') ?? '';
      return new Promise((resolve) => {
        held[city] = () => resolve({ json: async () => ({ results: [cities[city]] }) });
      });
    }) as unknown as typeof fetch;
  });
  afterEach(() => (globalThis.fetch = realFetch));

  const setup = () => {
    const c = TestBed.createComponent(DeckBrowserCustomise).componentInstance as any;
    return { c, browser: TestBed.inject(DeckBrowser) };
  };
  const find = (c: any, city: string) => c.findWeatherPlace({ value: city });

  it('a city the person typed is kept when the location answer comes later', async () => {
    const { c, browser } = setup();
    c.toggleWeather(); // "Show the weather" with no place asks for the location
    expect(c.locating()).toBe(true);
    const found = find(c, 'Paris');
    held['Paris'](null);
    await found;
    expect(browser.prefs().weather.place?.name).toBe('Paris, FR');
    geo.ok!({ coords: { latitude: 41.01, longitude: 28.98 } }); // then they press Allow
    await settle();
    expect(browser.prefs().weather.place?.name).toBe('Paris, FR');
    expect(c.locating()).toBe(false);
  });

  it('two searches answered out of order: the last one typed wins', async () => {
    const { c, browser } = setup();
    const first = find(c, 'Paris');
    const second = find(c, 'Rome');
    held['Rome'](null);
    await second;
    held['Paris'](null);
    await first;
    expect(browser.prefs().weather.place?.name).toBe('Rome, IT');
  });

  it('a search that answers after the weather was switched off does not switch it on again', async () => {
    const { c, browser } = setup();
    browser.setPrefs({ weather: { show: true, place: null, unit: 'c' } });
    const found = find(c, 'Paris');
    c.toggleWeather(); // off
    expect(browser.prefs().weather.show).toBe(false);
    held['Paris'](null);
    await found;
    expect(browser.prefs().weather.show).toBe(false);
  });
});
