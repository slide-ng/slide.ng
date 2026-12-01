import { cleanDrawings, cleanShared, initialShared, isOlder, mergeShared } from './shared-state';

describe('cleanShared', () => {
  it('keeps known keys with the right types', () => {
    const cursor = { x: 10, y: 20, style: 'laser' };
    expect(cleanShared({ page: 3, clicks: 1, clicksTotal: 4, cursor })).toEqual({
      page: 3,
      clicks: 1,
      clicksTotal: 4,
      cursor,
    });
  });

  it('keeps null for the cursor (it means "gone")', () => {
    expect(cleanShared({ cursor: null })).toEqual({ cursor: null });
  });

  it('drops unknown keys and values of the wrong type', () => {
    expect(
      cleanShared({
        page: '3',
        clicks: NaN,
        clicksTotal: -2,
        page2: 1.5,
        evil: 1,
        cursor: { x: 1, y: 2, style: 'bomb' },
      }),
    ).toEqual({});
    expect(cleanShared('nope')).toEqual({});
    expect(cleanShared(null)).toEqual({});
  });

  it('checks the timer and the last update', () => {
    expect(
      cleanShared({ timer: { status: 'running', startedAt: 5, pausedAt: 0 } }).timer?.status,
    ).toBe('running');
    expect(
      cleanShared({ timer: { status: 'flying', startedAt: 5, pausedAt: 0 } }).timer,
    ).toBeUndefined();
    expect(cleanShared({ lastUpdate: { id: 'a', type: 'viewer', time: 1 } }).lastUpdate?.type).toBe(
      'viewer',
    );
    expect(
      cleanShared({ lastUpdate: { id: 'a', type: 'admin', time: 1 } }).lastUpdate,
    ).toBeUndefined();
  });

  it("moves a timer from the sender's clock onto ours", () => {
    // The sender's clock is an hour ahead; the timer has run for a minute there and was paused 10 s ago.
    const hour = 3_600_000;
    const timer = {
      status: 'paused',
      startedAt: 1e9 + hour - 70_000,
      pausedAt: 1e9 + hour - 10_000,
    };
    expect(cleanShared({ timer: { ...timer, sentAt: 1e9 + hour } }, 1e9).timer).toEqual({
      status: 'paused',
      startedAt: 1e9 - 70_000,
      pausedAt: 1e9 - 10_000,
    });
    // Not started and not paused stay 0; without the sender's clock the times are taken as they are.
    expect(
      cleanShared({ timer: { status: 'stopped', startedAt: 0, pausedAt: 0, sentAt: 5 } }, 1e9)
        .timer,
    ).toEqual({ status: 'stopped', startedAt: 0, pausedAt: 0 });
    expect(cleanShared({ timer }, 1e9).timer?.startedAt).toBe(timer.startedAt);
  });

  it("moves the time of a move from the sender's clock onto ours", () => {
    // The sender's clock is an hour behind; it made the move 5 s before it sent it.
    const hour = 3_600_000;
    const update = { id: 'a', type: 'presenter', time: 1e9 - hour - 5000, sentAt: 1e9 - hour };
    expect(cleanShared({ lastUpdate: update }, 1e9).lastUpdate).toEqual({
      id: 'a',
      type: 'presenter',
      time: 1e9 - 5000,
    });
    // A presenter's first position (time 0) stays 0; without the sender's clock the time is taken as it is.
    expect(cleanShared({ lastUpdate: { ...update, time: 0 } }, 1e9).lastUpdate?.time).toBe(0);
    expect(
      cleanShared({ lastUpdate: { id: 'a', type: 'viewer', time: 7 } }, 1e9).lastUpdate?.time,
    ).toBe(7);
  });

  it('cuts a very long id', () => {
    expect(
      cleanShared({ lastUpdate: { id: 'x'.repeat(500), type: 'viewer', time: 1 } }).lastUpdate?.id
        .length,
    ).toBe(64);
  });
});

describe('the timer: the newest change wins', () => {
  it("moves a change's time onto our clock, and drops a junk one", () => {
    const timer = { status: 'stopped', startedAt: 0, pausedAt: 0 };
    expect(cleanShared({ timer: { ...timer, changedAt: 900, sentAt: 1000 } }, 5000).timer).toEqual({
      ...timer,
      changedAt: 4900,
    });
    expect(cleanShared({ timer: { ...timer, changedAt: 'x' } }).timer).toEqual(timer);
  });

  it('a timer changed before the one held is dropped; the rest of the message is taken', () => {
    const reset = { status: 'stopped' as const, startedAt: 0, pausedAt: 0, changedAt: 2000 };
    const state = { ...initialShared(), timer: reset };
    const stale = { status: 'running' as const, startedAt: 1000, pausedAt: 0, changedAt: 1000 };
    expect(mergeShared(state, { timer: stale, clicks: 2 })).toEqual({ ...state, clicks: 2 });
    const newer = { ...stale, changedAt: 3000 };
    expect(mergeShared(state, { timer: newer }).timer).toBe(newer);
    // A timer without a time (never changed) does not replace a changed one; it still fills a fresh window.
    const plain = { status: 'running' as const, startedAt: 1000, pausedAt: 0 };
    expect(mergeShared(state, { timer: plain }).timer).toBe(reset);
    expect(mergeShared(initialShared(), { timer: plain }).timer).toBe(plain);
  });
});

describe('cleanDrawings', () => {
  it('keeps slide numbers with text, including the empty text that means cleared', () => {
    expect(cleanDrawings({ 1: '<path/>', 2: '' })).toEqual({ 1: '<path/>', 2: '' });
  });

  it('drops bad slide numbers, non-text values and huge drawings', () => {
    expect(cleanDrawings({ 0: 'a', '-1': 'b', x: 'c', 3: 5, 4: 'z'.repeat(600_000) })).toEqual({});
  });
});

describe('cleanShared: the deck browser', () => {
  it('keeps a web address or null, and drops anything else', () => {
    expect(cleanShared({ browser: 'https://angular.dev/' })).toEqual({
      browser: 'https://angular.dev/',
    });
    expect(cleanShared({ browser: null })).toEqual({ browser: null });
    expect(cleanShared({ browser: 'javascript:alert(1)' })).toEqual({});
    expect(cleanShared({ browser: 3 })).toEqual({});
  });
});

describe('isOlder: moves made at the same moment', () => {
  it('goes by time when the stamps are far apart or from one window', () => {
    expect(isOlder({ time: 1000, id: 'b' }, { time: 2000, id: 'a' })).toBe(true);
    expect(isOlder({ time: 2000, id: 'a' }, { time: 1000, id: 'b' })).toBe(false);
    expect(isOlder({ time: 1001, id: 'a' }, { time: 1002, id: 'a' })).toBe(true);
    expect(isOlder({ time: 1002, id: 'a' }, { time: 1002, id: 'a' })).toBe(false);
  });

  it('orders windows by id when the stamps are within the time a message needs, the same from both sides', () => {
    const p = { time: 1000, id: 'p' };
    const v = { time: 1005, id: 'v' };
    expect(isOlder(p, v)).toBe(true);
    expect(isOlder(v, p)).toBe(false);
    const p2 = { time: 1005, id: 'p' };
    const v2 = { time: 1000, id: 'v' };
    expect(isOlder(p2, v2)).toBe(true);
    expect(isOlder(v2, p2)).toBe(false);
  });

  it('keeps 0 older than any time, and a passed-on move after the move it passes on', () => {
    expect(isOlder({ time: 0, id: 'z' }, { time: 5, id: 'a' })).toBe(true);
    expect(isOlder({ time: 5, id: 'a' }, { time: 0, id: 'z' })).toBe(false);
    const viewer = { time: 1000, id: 'z' };
    const passed = { time: 1001, id: 'a', via: 'z' };
    expect(isOlder(viewer, passed)).toBe(true);
    expect(isOlder(passed, viewer)).toBe(false);
  });
});

describe('the timer: two changes made at the same moment', () => {
  const timer = (status: 'running' | 'stopped', changedAt: number, changedBy: string) => ({
    status,
    startedAt: 0,
    pausedAt: 0,
    changedAt,
    changedBy,
  });

  it('keeps the change of the window with the higher id, whichever arrives', () => {
    const run = { ...initialShared(), timer: timer('running', 1000, 'a') };
    const stop = { ...initialShared(), timer: timer('stopped', 1004, 'b') };
    expect(mergeShared(run, { timer: stop.timer }).timer.status).toBe('stopped');
    expect(mergeShared(stop, { timer: run.timer }).timer.status).toBe('stopped');
  });

  it('takes the id of the window from a message', () => {
    const t = { status: 'running', startedAt: 1, pausedAt: 0, changedAt: 5, changedBy: 'win-1' };
    expect(cleanShared({ timer: t }).timer?.changedBy).toBe('win-1');
    expect(cleanShared({ timer: { ...t, changedBy: 7 } }).timer?.changedBy).toBeUndefined();
  });
});

describe('the deck browser address: two changes made at the same moment', () => {
  it('takes the time of the change from a message, on our clock', () => {
    const data = { browser: 'https://a.test/', browserAt: 1000, browserBy: 'w1', sentAt: 1000 };
    expect(cleanShared(data, 1003)).toMatchObject({
      browser: 'https://a.test/',
      browserAt: 1003,
      browserBy: 'w1',
    });
    expect(cleanShared({ browser: null }).browserAt).toBeUndefined();
  });

  it('keeps the newer address, the higher id when they are within a message of each other', () => {
    const a = { ...initialShared(), browser: 'https://a.test/', browserAt: 1000, browserBy: 'a' };
    const b = { browser: 'https://b.test/', browserAt: 1004, browserBy: 'b' };
    expect(mergeShared(a, b).browser).toBe('https://b.test/');
    expect(mergeShared({ ...initialShared(), ...b }, a).browser).toBe('https://b.test/');
    expect(mergeShared(a, { ...b, browserAt: 9000 }).browser).toBe('https://b.test/');
    expect(mergeShared({ ...initialShared(), ...b, browserAt: 9000 }, a).browser).toBe(
      'https://b.test/',
    );
  });

  it('takes an address that has no time (an older window)', () => {
    const a = { ...initialShared(), browser: 'https://a.test/', browserAt: 1000, browserBy: 'a' };
    expect(mergeShared(a, { browser: 'https://c.test/' }).browser).toBe('https://c.test/');
  });
});
