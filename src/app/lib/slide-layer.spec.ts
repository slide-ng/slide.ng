import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { LAYERS } from '../../slides/generated/layers';
import { SLIDE_NO } from './slide-context';
import { SlideLayer } from './slide-layer';

let built = 0;

@Component({ selector: 'plain-layer', template: 'plain' })
class PlainLayer {
  constructor() {
    built++;
  }
}

@Component({ selector: 'numbered-layer', template: '{{ no }}' })
class NumberedLayer {
  protected no = inject(SLIDE_NO);
  constructor() {
    built++;
  }
}

@Component({
  imports: [SlideLayer],
  template: '<app-slide-layer name="global-top" [no]="no()" />',
})
class Host {
  no = signal(1);
}

async function show(layer: typeof PlainLayer | typeof NumberedLayer) {
  LAYERS['global-top'] = layer;
  built = 0;
  const fixture = TestBed.createComponent(Host);
  const go = async (no: number) => {
    fixture.componentInstance.no.set(no);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await go(1);
  return { go, text: () => fixture.nativeElement.textContent.trim() };
}

describe('SlideLayer for a global layer', () => {
  const was = LAYERS['global-top'];
  afterEach(() => (LAYERS['global-top'] = was));

  it('keeps a layer that does not ask for SLIDE_NO from slide to slide', async () => {
    const { go } = await show(PlainLayer);
    await go(2);
    await go(3);
    expect(built).toBe(1);
  });

  it('builds a layer that reads SLIDE_NO again for each slide, so it shows that number', async () => {
    const { go, text } = await show(NumberedLayer);
    expect(text()).toBe('1');
    await go(2);
    expect(text()).toBe('2');
    expect(built).toBe(2);
  });
});
