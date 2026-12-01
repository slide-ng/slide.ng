import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Nav } from '../lib/nav';
import { firstMoveTime, isLocalPage, startNavSync } from './nav-sync';
import { SyncState } from './sync-state';
import { SYNC_TRANSPORTS, SyncTransport } from './transport';

describe('isLocalPage', () => {
  it('knows the local host names', () => {
    for (const hostname of ['localhost', '127.0.0.1', '[::1]'])
      expect(isLocalPage({ protocol: 'http:', hostname })).toBe(true);
  });

  it('counts a folder opened from disk as local', () => {
    expect(isLocalPage({ protocol: 'file:', hostname: '' })).toBe(true);
  });

  it('does not trust another machine or an empty host name on the web', () => {
    expect(isLocalPage({ protocol: 'https:', hostname: 'talk.example.com' })).toBe(false);
    expect(isLocalPage({ protocol: 'http:', hostname: '192.168.1.5' })).toBe(false);
    expect(isLocalPage({ protocol: 'http:', hostname: '' })).toBe(false);
  });
});

describe('firstMoveTime', () => {
  it('keeps the time of the last move when the page reloads at that move', () => {
    expect(firstMoveTime({ page: 3, clicks: 1, time: 1234 }, 3, 1)).toBe(1234);
  });

  it('is 0 (older than any move) for a new page, another position or junk', () => {
    expect(firstMoveTime(null, 1, 0)).toBe(0);
    expect(firstMoveTime({ page: 3, clicks: 1, time: 1234 }, 1, 0)).toBe(0);
    expect(firstMoveTime({ page: 3, clicks: 1, time: 'x' }, 3, 1)).toBe(0);
    expect(firstMoveTime('nope', 3, 1)).toBe(0);
  });
});

// A viewer (or presenter) window with a fake Nav; `deliver` plays the messages of the other windows.
function viewer(isPresenter = false) {
  let deliver: (channel: string, data: unknown) => void = () => {};
  const sent: { channel: string; data: any }[] = [];
  const transport: SyncTransport = {
    send: (channel, data) => sent.push({ channel, data }),
    listen: (h) => (deliver = h),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: SYNC_TRANSPORTS, multi: true, useValue: transport }],
  });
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
  TestBed.runInInjectionContext(() => startNavSync(nav));
  TestBed.tick();
  // `tick: false`: the next message comes before the effects run.
  const move = (
    id: string,
    page: number,
    time: number,
    sentAt: number,
    tick = true,
    type: 'presenter' | 'viewer' = 'presenter',
  ) => {
    deliver('shared', { page, clicks: 0, lastUpdate: { id, type, time, sentAt } });
    if (tick) TestBed.tick();
    return no();
  };
  return { move, nav, sent };
}

describe('startNavSync (a viewer)', () => {
  it("does not go back to a presenter page's first position after it (re)loads", () => {
    const { move } = viewer();
    const now = Date.now();
    expect(move('a', 3, now, now)).toBe(3); // presenter A moves to slide 3
    expect(move('b', 1, 0, now + 10)).toBe(3); // presenter B (re)loads on slide 1: not a move
    expect(move('b', 2, now + 20, now + 20)).toBe(2); // B moves: it leads now
  });

  it("joins an idle presenter's first position from the start of the deck, and keeps any other slide", () => {
    const { move, nav } = viewer();
    const now = Date.now();
    expect(move('b', 4, 0, now)).toBe(4); // at slide 1: a viewer that opens later joins the presenter
    nav.jump(3, 0); // a window at /3 (reloaded there after the presenter that moved was closed)
    expect(move('c', 5, 0, now)).toBe(3); // C opened at slide 5 and never moved: not a move
    expect(move('c', 2, now + 1010, now + 10)).toBe(2); // C moves a second after our own move: followed
  });

  it('takes the newest of two answers to its hello that come before it looks, in either order', () => {
    const now = Date.now();
    for (const [first, second] of [
      [
        ['a', 3, now - 5000],
        ['b', 1, 0],
      ],
      [
        ['b', 1, 0],
        ['a', 3, now - 5000],
      ],
    ] as const) {
      TestBed.resetTestingModule();
      const { move } = viewer();
      move(first[0], first[1], first[2], now, false);
      expect(move(second[0], second[1], second[2], now)).toBe(3); // A moved last: slide 3, not B's slide 1
    }
  });

  it('follows a newer move of a presenter whose clock is behind, not an older one of a clock that is ahead', () => {
    const { move } = viewer();
    const now = Date.now(),
      hour = 3_600_000;
    expect(move('a', 3, now + hour, now + hour)).toBe(3); // A's clock is an hour ahead
    expect(move('b', 2, now - hour + 10, now - hour + 10)).toBe(2); // B's clock is an hour behind, moved later
    // A minute on, A answers a late window's hello with its move from before: older, by its own clock too.
    expect(move('a', 3, now + hour, now + hour + 60_000)).toBe(2);
  });
});

describe("startNavSync (MCP's goto_slide)", () => {
  // goto_slide sends a viewer move (for presenters) and a presenter move (for viewers) with the same time. Both often come
  // before the windows' effects run.
  for (const isPresenter of [true, false]) {
    it(`moves a ${isPresenter ? 'presenter' : 'viewer'} window when both moves come before it looks`, () => {
      const { move } = viewer(isPresenter);
      const now = Date.now();
      for (const page of [4, 2, 5]) {
        const t = now + page;
        move('slide-ng-mcp', page, t, t, false, 'viewer');
        expect(move('slide-ng-mcp', page, t, t, true, 'presenter')).toBe(page);
      }
    });
  }

  it('follows the next move of a window whose move it passed on, whatever the order of the ids', () => {
    for (const side of ['before', 'after']) {
      TestBed.resetTestingModule();
      const { move } = viewer(true);
      const own = TestBed.inject(SyncState).id;
      const id = side === 'before' ? `!${own}` : `${own}~`;
      const now = Date.now();
      move(id, 4, now, now, true, 'viewer'); // the presenter passes it on, with a move of its own
      expect(move(id, 2, now + 1, now + 1, true, 'viewer')).toBe(2);
    }
  });

  it('a viewer that takes the move as it came tells the dev server it landed, on the hub-only channel', () => {
    const { move, sent } = viewer();
    const now = Date.now();
    sent.length = 0;
    move('slide-ng-mcp', 4, now, now, false, 'viewer');
    expect(move('slide-ng-mcp', 4, now, now, true, 'presenter')).toBe(4);
    // goto_slide waits for this instead of a fixed time; no window follows a `position` message.
    expect(sent).toEqual([{ channel: 'position', data: { page: 4, clicks: 0 } }]);
  });

  it('both moves are seen also when the clock ticks between the two', () => {
    const { move } = viewer(true);
    const now = Date.now();
    move('slide-ng-mcp', 4, now, now, false, 'viewer');
    // The presenter move came a millisecond later: on our clock it is newer than the viewer move.
    expect(move('slide-ng-mcp', 4, now + 1, now, true, 'presenter')).toBe(4);
  });
});
