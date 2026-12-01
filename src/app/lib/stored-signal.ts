import { DestroyRef, WritableSignal, effect, inject, signal } from '@angular/core';
import { scopedKey } from './deck-scope';

function parse<T>(text: string, initial: T): T {
  const value = JSON.parse(text);
  // Merge objects with the default so a value saved by an older version still has every key.
  return initial && typeof initial === 'object' && !Array.isArray(initial)
    ? { ...initial, ...value }
    : value;
}

function read<T>(key: string, initial: T): T {
  try {
    const text = localStorage.getItem(key);
    return text == null ? initial : parse(text, initial);
  } catch {
    return initial; // storage blocked or the text is not JSON: start from the default
  }
}

/**
 * A signal that remembers its value in localStorage (Slidev's useLocalStorage), under `key` of this deck only (deck-scope.ts):
 * two decks on one origin keep their own settings.
 * A change saved by another window of the browser is taken over, so this window does not write its old copy back over it.
 * Call it where Angular allows `effect()`: a constructor or a field initializer.
 */
export function storedSignal<T>(name: string, initial: T): WritableSignal<T> {
  const key = scopedKey(name);
  const value = signal<T>(read(key, initial));
  effect(() => {
    const current = value();
    try {
      localStorage.setItem(key, JSON.stringify(current));
    } catch {
      /* the choice just is not remembered */
    }
  });
  const follow = (e: StorageEvent) => {
    if (e.key !== key || e.newValue == null) return;
    try {
      const saved = parse(e.newValue, initial);
      if (JSON.stringify(saved) !== JSON.stringify(value())) value.set(saved);
    } catch {
      // not JSON: keep ours
    }
  };
  window.addEventListener('storage', follow);
  inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', follow));
  return value;
}
