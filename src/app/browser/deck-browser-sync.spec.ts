import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DevApi } from '../dev/dev-api';
import { SyncState } from '../sync/sync-state';
import { SYNC_TRANSPORTS, SyncTransport } from '../sync/transport';
import { DeckBrowser } from './deck-browser';

// Two windows of one deck, joined by a channel whose messages the test releases by hand.
class Wire implements SyncTransport {
  out: [string, unknown][] = [];
  handler: (channel: string, data: unknown) => void = () => {};
  peer!: Wire;
  send(channel: string, data: unknown) {
    this.peer.out.push([channel, data]);
  }
  listen(handler: (channel: string, data: unknown) => void) {
    this.handler = handler;
  }
  deliver() {
    for (const [channel, data] of this.out.splice(0)) this.handler(channel, data);
  }
}

describe('deck browser in two windows', () => {
  const fakeDev = { enabled: true, get: async () => null, send: async () => true };
  const pair = () => {
    const w1 = new Wire();
    const w2 = new Wire();
    w1.peer = w2;
    w2.peer = w1;
    const parent = TestBed.inject(EnvironmentInjector);
    const open = (wire: Wire) =>
      createEnvironmentInjector(
        [
          { provide: SYNC_TRANSPORTS, multi: true, useValue: wire },
          { provide: DevApi, useValue: fakeDev },
          SyncState,
          DeckBrowser,
        ],
        parent,
      );
    const a = open(w1).get(DeckBrowser);
    const b = open(w2).get(DeckBrowser);
    TestBed.tick();
    return { w1, w2, a, b };
  };

  let now = 1_000;
  beforeEach(() => {
    localStorage.clear();
    now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  it('both windows move at once: they end up on the same page', () => {
    const { w1, w2, a, b } = pair();
    a.openUrl('https://a.test/');
    TestBed.tick();
    now += 5; // the second move is a little later, but before the first one arrives
    b.openUrl('https://b.test/');
    TestBed.tick(); // each window's first effect tells the other
    w1.deliver();
    w2.deliver(); // the messages cross
    TestBed.tick(); // each window's second effect follows what it received
    w1.deliver();
    w2.deliver();
    TestBed.tick();
    expect(a.shown()).toBe(b.shown());
  });

  it('a later move in one window is followed by the other', () => {
    const { w1, w2, a, b } = pair();
    a.openUrl('https://a.test/');
    TestBed.tick();
    w2.deliver();
    TestBed.tick();
    expect(b.shown()).toBe('https://a.test/');
    now += 1_000; // a person moves a second later, not within the time of a message
    b.openUrl('https://b.test/');
    TestBed.tick();
    w1.deliver();
    TestBed.tick();
    expect(a.shown()).toBe('https://b.test/');
  });
});
