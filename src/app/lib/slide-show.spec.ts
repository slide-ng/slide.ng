import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Nav } from './nav';
import { SlideShow } from './slide-show';
import { Ui } from './ui-state';

class NoResize {
  observe() {}
  disconnect() {}
}

function setup(first = '1') {
  vi.stubGlobal('ResizeObserver', NoResize);
  Element.prototype.getAnimations = () => [];
  const params = new BehaviorSubject(convertToParamMap({ no: first }));
  const route = { paramMap: params, snapshot: { paramMap: params.value, data: {} } };
  const location = { path: () => '', replaceState: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      Nav,
      Ui,
      { provide: ActivatedRoute, useValue: route },
      { provide: Router, useValue: { navigate: vi.fn() } },
      { provide: Location, useValue: location },
    ],
  });
  const fixture = TestBed.createComponent(SlideShow);
  const go = async (no: string) => {
    params.next(convertToParamMap({ no }));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, go, nav: TestBed.inject(Nav) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
});

describe('SlideShow and an address that names no slide', () => {
  it('draws slide 1 when the address goes from no slide to slide 1', async () => {
    const { fixture, go, nav } = setup('no-such-slide');
    await go('no-such-slide');
    expect(nav.ctx()).toBeNull();
    await go('1');
    expect(nav.ctx()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#slide-content').children.length).toBeGreaterThan(
      3,
    );
  });

  it('takes slide 1 away when the address goes from slide 1 to no slide', async () => {
    const { go, nav } = setup('1');
    await go('1');
    expect(nav.ctx()).not.toBeNull();
    await go('no-such-slide');
    expect(nav.ctx()).toBeNull();
  });
});
