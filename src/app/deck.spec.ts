import { afterEach, describe, expect, it, vi } from 'vitest';
import { Deck } from './deck';

// `anchor` only reads the event and `openInBrowser`, so it runs on a stand-in for the component.
const anchor = (e: Event) =>
  (Deck.prototype as unknown as { anchor(e: Event): void }).anchor.call(
    { openInBrowser: () => false },
    e,
  );

describe('Deck in-slide anchors', () => {
  afterEach(() => (document.body.innerHTML = ''));

  const click = (href: string, id: string) => {
    document.body.innerHTML = `<a href="${href}">link</a><h2 id="${id}">target</h2>`;
    const target = document.querySelector('h2') as HTMLElement;
    target.scrollIntoView = vi.fn();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: document.querySelector('a') });
    return { event, target };
  };

  it('scrolls to a heading named by a percent-encoded id', () => {
    const { event, target } = click('#a%20b', 'a b');
    anchor(event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).toHaveBeenCalled();
  });

  it('uses the id as written when it is not valid percent-encoding, instead of throwing', () => {
    const { event, target } = click('#50%', '50%');
    expect(() => anchor(event)).not.toThrow();
    expect(target.scrollIntoView).toHaveBeenCalled();
  });
});
