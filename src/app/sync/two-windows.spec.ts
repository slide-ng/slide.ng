import { EnvironmentInjector, createEnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Nav } from '../lib/nav';
import { Timer } from '../presenter/timer';
import { TimerPrefs } from '../ui/timer-prefs';
import { startNavSync } from './nav-sync';
import { SyncState } from './sync-state';
import { SYNC_TRANSPORTS, SyncTransport } from './transport';

// Two windows of one deck, joined by a bus that the test delivers by hand (so a message can take a few ms).
type Msg = { channel: string; data: unknown };
function windows<T>(
  names: [string, string],
  make: (injector: EnvironmentInjector, name: string) => T,
) {
  const inbox: Record<string, Msg[]> = { [names[0]]: [], [names[1]]: [] };
  const handlers: Record<string, (c: string, d: unknown) => void> = {};
  const made = names.map((name) => {
    const other = name === names[0] ? names[1] : names[0];
    const transport: SyncTransport = {
      send: (channel, data) => inbox[other].push({ channel, data: structuredClone(data) }),
      listen: (h) => (handlers[name] = h),
    };
    const injector = createEnvironmentInjector(
      [
        SyncState,
        Timer,
        TimerPrefs,
        { provide: SYNC_TRANSPORTS, multi: true, useValue: transport },
      ],
      TestBed.inject(EnvironmentInjector),
    );
    return make(injector, name);
  });
  const deliver = (to: string) => {
    for (const m of inbox[to].splice(0)) handlers[to](m.channel, m.data);
  };
  return { a: made[0], b: made[1], deliver };
}

function navWindow(injector: EnvironmentInjector, isPresenter: boolean) {
  const no = signal(1),
    clicks = signal(0);
  const nav = {
    isPresenter,
    no,
    clicks,
    clicksTotal: signal(0),
    ready: signal(true),
    total: 5,
    jump: (p: number, c: number) => (no.set(p), clicks.set(c)),
  } as unknown as Nav;
  injector.runInContext?.(() => startNavSync(nav));
  return { no, sync: injector.get(SyncState) };
}

describe('two windows that change the same thing within the time a message needs', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => vi.useRealTimers());

  // The presenter goes to slide 3 and a viewer on this machine to slide 5, `gap` ms later; each message needs 3 ms.
  function bothMove(order: 'presenterFirst' | 'viewerFirst', gap = 2) {
    const w = windows(['P', 'V'], (injector, name) => navWindow(injector, name === 'P'));
    TestBed.tick();
    w.deliver('P');
    w.deliver('V');
    TestBed.tick();
    vi.advanceTimersByTime(10_000);
    const [first, second] = order === 'presenterFirst' ? [w.a, w.b] : [w.b, w.a];
    first.no.set(3);
    TestBed.tick();
    if (gap > 3) {
      vi.advanceTimersByTime(3);
      w.deliver('P');
      w.deliver('V');
      TestBed.tick();
    }
    vi.advanceTimersByTime(gap > 3 ? gap - 3 : gap);
    second.no.set(5);
    TestBed.tick();
    vi.advanceTimersByTime(3);
    for (let i = 0; i < 2; i++) {
      w.deliver('P');
      w.deliver('V');
      TestBed.tick();
    }
    return w;
  }

  it('slides: both end on the same slide', () => {
    for (let i = 0; i < 20; i++) {
      TestBed.resetTestingModule();
      const w = bothMove(i % 2 ? 'presenterFirst' : 'viewerFirst');
      expect(w.a.no()).toBe(w.b.no());
      expect([3, 5]).toContain(w.a.no());
    }
  });

  it('slides: the later move wins when it is made a second after', () => {
    for (let i = 0; i < 20; i++) {
      TestBed.resetTestingModule();
      const w = bothMove(i % 2 ? 'presenterFirst' : 'viewerFirst', 1000);
      expect([w.a.no(), w.b.no()]).toEqual([5, 5]);
    }
  });

  it('timer: both end with the same status', () => {
    for (let i = 0; i < 20; i++) {
      TestBed.resetTestingModule();
      const w = windows(['A', 'B'], (injector) => injector.get(Timer));
      TestBed.tick();
      w.a.start();
      vi.advanceTimersByTime(2);
      w.b.reset();
      vi.advanceTimersByTime(3);
      w.deliver('A');
      w.deliver('B');
      TestBed.tick();
      expect(w.a.status()).toBe(w.b.status());
    }
  });

  it('timer: the later change wins when it is made a second after', () => {
    for (let i = 0; i < 20; i++) {
      TestBed.resetTestingModule();
      const w = windows(['A', 'B'], (injector) => injector.get(Timer));
      TestBed.tick();
      w.a.start();
      vi.advanceTimersByTime(3);
      w.deliver('B');
      TestBed.tick();
      vi.advanceTimersByTime(1000);
      w.b.reset();
      vi.advanceTimersByTime(3);
      w.deliver('A');
      w.deliver('B');
      TestBed.tick();
      expect([w.a.status(), w.b.status()]).toEqual(['stopped', 'stopped']);
    }
  });

  it('browser: both end on the same address', () => {
    for (let i = 0; i < 20; i++) {
      TestBed.resetTestingModule();
      const w = windows(['A', 'B'], (injector) => injector.get(SyncState));
      TestBed.tick();
      w.a.patchShared({ browser: 'https://a.test/' });
      vi.advanceTimersByTime(2);
      w.b.patchShared({ browser: 'https://b.test/' });
      vi.advanceTimersByTime(3);
      w.deliver('A');
      w.deliver('B');
      expect(w.a.shared().browser).toBe(w.b.shared().browser);
    }
  });

  it("browser: a change made right after seeing the other window's change wins in both, whatever the ids", () => {
    for (let i = 0; i < 20; i++) {
      TestBed.resetTestingModule();
      const w = windows(['A', 'B'], (injector) => injector.get(SyncState));
      TestBed.tick();
      w.a.patchShared({ browser: 'https://a.test/' });
      vi.advanceTimersByTime(3);
      w.deliver('B');
      w.b.patchShared({ browser: null }); // closed a few ms after it opened
      vi.advanceTimersByTime(3);
      w.deliver('A');
      expect(w.a.shared().browser).toBeNull();
      expect(w.b.shared().browser).toBeNull();
    }
  });
});
