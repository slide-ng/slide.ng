import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ScreenMirror } from './screen-mirror';

describe('ScreenMirror', () => {
  it('stops the screen share when the component is destroyed', async () => {
    let live = 1;
    const track = { addEventListener() {}, stop: () => live-- };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getDisplayMedia: async () => stream },
    });
    const fixture = TestBed.createComponent(ScreenMirror);
    fixture.detectChanges();
    await (fixture.componentInstance as unknown as { start(): Promise<void> }).start();
    fixture.detectChanges();
    fixture.destroy();
    expect(live).toBe(0);
  });
});
