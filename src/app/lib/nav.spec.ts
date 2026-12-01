import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { CLICKS_TOTAL, ClicksContext } from './clicks';
import { Nav, clicksQuery, findSlide, slideAddress } from './nav';

describe('findSlide', () => {
  const aliases = [null, 'intro', null];
  it('reads a number and keeps it between the first and the last slide', () => {
    expect(findSlide('2', 3, aliases)).toBe(2);
    expect(findSlide('99', 3, aliases)).toBe(3);
    expect(findSlide('0', 3, aliases)).toBe(1);
  });
  it('finds a slide by its routeAlias', () => {
    expect(findSlide('intro', 3, aliases)).toBe(2);
  });
  it('gives null when nothing matches', () => {
    expect(findSlide('nope', 3, aliases)).toBeNull();
  });
});

describe('slideAddress', () => {
  it('reads the slide part of a markdown link', () => {
    expect(slideAddress('4')).toBe('4');
    expect(slideAddress('/4')).toBe('4');
    expect(slideAddress('./intro')).toBe('intro');
    expect(slideAddress('#/4')).toBe('4');
    expect(slideAddress('/intro#part')).toBe('intro');
    expect(slideAddress('./café')).toBe('café');
    expect(slideAddress('./🚀')).toBe('🚀');
    expect(slideAddress('./My%20Alias')).toBe('My Alias');
  });
  it('gives null for other addresses', () => {
    expect(slideAddress('https://example.org/4')).toBeNull();
    expect(slideAddress('/file.pdf')).toBeNull();
    expect(slideAddress('/a/b')).toBeNull();
    expect(slideAddress('#part')).toBeNull();
  });
});

describe('clicksQuery', () => {
  it('leaves ?clicks= out at click 0, as Slidev does', () => {
    expect(clicksQuery(0)).toBeUndefined();
    expect(clicksQuery(3)).toBe('3');
  });
});

describe('Nav.go to the slide on screen', () => {
  function setup(no = '2') {
    const params = new BehaviorSubject(convertToParamMap({ no }));
    const navigate = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        Nav,
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params, snapshot: { paramMap: params.value, data: {} } },
        },
        { provide: Router, useValue: { navigate } },
        { provide: Location, useValue: { path: () => '', replaceState() {} } },
      ],
    });
    const nav = TestBed.inject(Nav);
    const injector = Injector.create({
      providers: [ClicksContext, { provide: CLICKS_TOTAL, useValue: 4 }],
      parent: TestBed.inject(Injector),
    });
    const ctx = injector.get(ClicksContext);
    nav.setContext(2, ctx);
    ctx.setCurrent(2);
    const query = () => navigate.mock.calls.at(-1)![1].queryParams;
    return { nav, ctx, navigate, query };
  }

  it('keeps ?clicks= at the click the screen shows', () => {
    const { nav, navigate, query } = setup();
    nav.go(2);
    expect(navigate).toHaveBeenCalledOnce();
    expect(query()).toEqual({ clicks: '2' });
  });

  it('goes to the clicks it is asked for, and leaves the click of another slide at 0', () => {
    const { nav, ctx, query } = setup();
    nav.go(3);
    expect(query()).toEqual({ clicks: undefined });
    nav.go(2, 1);
    expect(ctx.current()).toBe(1);
    expect(query()).toEqual({ clicks: '1' });
  });
});
