import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { scopedKey } from './deck-scope';
import { storedSignal } from './stored-signal';

// What another window of the browser does: it writes the key, and this window is told with a `storage` event.
function otherWindowWrites(name: string, value: unknown) {
  const newValue = JSON.stringify(value);
  localStorage.setItem(scopedKey(name), newValue);
  window.dispatchEvent(new StorageEvent('storage', { key: scopedKey(name), newValue }));
}

describe('storedSignal', () => {
  beforeEach(() => localStorage.clear());

  const make = <T>(name: string, initial: T) =>
    TestBed.runInInjectionContext(() => storedSignal(name, initial));

  it('follows a change another window saved, so its next write does not undo it', () => {
    const list = make<string[]>('bookmarks', []);
    TestBed.tick();
    otherWindowWrites('bookmarks', ['b.test']);
    expect(list()).toEqual(['b.test']);
    list.update((l) => [...l, 'a.test']);
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem(scopedKey('bookmarks'))!)).toEqual(['b.test', 'a.test']);
  });

  it('keeps every key of an object whose saved copy lacks one', () => {
    const prefs = make('prefs', { clock: false, weather: false });
    otherWindowWrites('prefs', { clock: true });
    expect(prefs()).toEqual({ clock: true, weather: false });
  });

  it('ignores other keys, a removed key and text that is not JSON', () => {
    const n = make('count', 1);
    otherWindowWrites('other', 5);
    window.dispatchEvent(new StorageEvent('storage', { key: scopedKey('count'), newValue: null }));
    window.dispatchEvent(new StorageEvent('storage', { key: scopedKey('count'), newValue: '{' }));
    expect(n()).toBe(1);
  });
});
