import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Ui } from '../lib/ui-state';
import { Box } from './drag-math';
import { DragControls } from './drag-controls';
import { DragState } from './drag-state';

function box(x = 10) {
  return {
    kind: 'box' as const,
    slideNo: 1,
    el: document.createElement('div'),
    value: signal<Box>({ x, y: 10, w: 100, h: 50, rot: 0 }),
    commit: vi.fn<() => void>(),
  };
}
function setup() {
  TestBed.configureTestingModule({ providers: [Ui] });
  const fixture = TestBed.createComponent(DragControls);
  fixture.detectChanges();
  const page = fixture.componentInstance as unknown as {
    startResize(e: unknown, corner: string): void;
    onMove(e: unknown): void;
    end(e: unknown): void;
  };
  const drag = TestBed.inject(DragState);
  // A pointer event as the handle gets it, for a pointer that is held.
  const at = (x: number, y: number) => ({
    clientX: x,
    clientY: y,
    pointerId: 1,
    shiftKey: false,
    preventDefault() {},
    stopPropagation() {},
    currentTarget: { setPointerCapture() {}, releasePointerCapture() {} },
  });
  const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
  return { fixture, page, drag, at, key };
}

describe('drag controls: when a move is written', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('writes the nudges of an element that was left for another one within the pause', () => {
    const { drag, key, fixture } = setup();
    const a = box(),
      b = box();
    drag.active.set(a);
    fixture.detectChanges();
    key('ArrowRight');
    drag.active.set(b);
    fixture.detectChanges();
    key('ArrowRight');
    vi.advanceTimersByTime(400);
    expect(a.commit).toHaveBeenCalledTimes(1);
    expect(b.commit).toHaveBeenCalledTimes(1);
  });

  it('writes a resize when Escape comes while the handle is held', () => {
    const { drag, key, page, at, fixture } = setup();
    const a = box();
    drag.active.set(a);
    fixture.detectChanges();
    page.startResize(at(0, 0), 'se');
    page.onMove(at(30, 20));
    key('Escape');
    expect(a.commit).toHaveBeenCalledTimes(1);
  });

  it('does not write a click on a handle that moved nothing', () => {
    const { drag, page, at, fixture } = setup();
    const a = box();
    drag.active.set(a);
    fixture.detectChanges();
    page.startResize(at(5, 5), 'se');
    page.end(at(5, 5));
    expect(a.commit).not.toHaveBeenCalled();
  });

  it('writes a resize that was dragged and let go', () => {
    const { drag, page, at, fixture } = setup();
    const a = box();
    drag.active.set(a);
    fixture.detectChanges();
    page.startResize(at(5, 5), 'se');
    page.onMove(at(25, 25));
    page.end(at(25, 25));
    expect(a.commit).toHaveBeenCalledTimes(1);
  });
});
