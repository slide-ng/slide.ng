import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DRAWINGS } from '../../slides/generated';
import { DevApi } from '../dev/dev-api';
import { SyncState } from '../sync/sync-state';
import { drawingsKey, startPersistence } from './persistence';

const FILE = '<path d="M0 0L5 5"/>';
const OLD = '<path d="M9 9L1 1"/>';
const OTHER = '<path d="M7 7L8 8"/>';

// DRAWINGS is what the generator found in .slide-ng/drawings/: here slide 2 only.
function setup(enabled = true) {
  vi.useFakeTimers();
  localStorage.clear();
  DRAWINGS[2] = FILE;
  const puts: [string, unknown][] = [];
  const api = {
    enabled,
    send: async (_m: string, path: string, body: unknown) => (puts.push([path, body]), true),
  };
  TestBed.configureTestingModule({ providers: [{ provide: DevApi, useValue: api }] });
  return { puts, sync: () => TestBed.inject(SyncState) };
}
const start = (persist: boolean, share = true) => {
  TestBed.runInInjectionContext(() => startPersistence(persist, share));
  TestBed.tick();
};
const stored = () => JSON.parse(localStorage.getItem(drawingsKey()) ?? '{}');

describe('drawings persistence', () => {
  afterEach(() => {
    delete DRAWINGS[2];
    localStorage.clear();
    vi.useRealTimers();
  });

  describe('with drawings.persist and the dev server', () => {
    it('starts from the files, not from an older copy in the browser, and writes nothing it did not draw', async () => {
      const { puts, sync } = setup();
      // An earlier session of this browser kept its own version of slide 2, and a slide 3 that is no file any more.
      localStorage.setItem(drawingsKey(), JSON.stringify({ 2: OLD, 3: OTHER }));
      start(true);
      await vi.advanceTimersByTimeAsync(2000);
      expect(puts).toEqual([]);
      expect(sync().drawings()).toEqual({ 2: FILE });
    });

    it('writes a stroke drawn in this page', async () => {
      const { puts, sync } = setup();
      start(true);
      sync().drawings.update((d) => ({ ...d, 3: OTHER }));
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(2000);
      expect(puts).toEqual([['/drawings/3', { svg: OTHER }]]);
    });
  });

  describe('without the dev server (a built deck)', () => {
    it('lays the browser copy over the files', async () => {
      const { puts, sync } = setup(false);
      localStorage.setItem(drawingsKey(), JSON.stringify({ 2: OLD }));
      start(true);
      await vi.advanceTimersByTimeAsync(2000);
      expect(puts).toEqual([]);
      expect(sync().drawings()).toEqual({ 2: OLD });
    });
  });

  describe('a window that does not share its drawings (syncAll: false)', () => {
    it('does not write them to the key the other windows read', async () => {
      const { sync } = setup(false);
      start(false, false);
      sync().drawings.update((d) => ({ ...d, 1: OTHER }));
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(2000);
      expect(stored()[1]).toBeUndefined();
    });

    it('does not write them to the files either', async () => {
      const { puts, sync } = setup();
      start(true, false);
      sync().drawings.update((d) => ({ ...d, 1: OTHER }));
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(2000);
      expect(puts).toEqual([]);
    });

    it('a window that shares them writes them', async () => {
      const { sync } = setup(false);
      start(false, true);
      sync().drawings.update((d) => ({ ...d, 1: OTHER }));
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(2000);
      expect(stored()[1]).toBe(OTHER);
    });
  });
});
