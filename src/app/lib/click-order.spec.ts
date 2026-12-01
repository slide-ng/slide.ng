import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ClicksContext } from './clicks';
import { Nav } from './nav';
import { SlideNgClick } from './slide-ng-click';
import { SlideNgClickGap } from './slide-ng-click-gap';
import { SlideNgClicks } from './slide-ng-clicks';
import { SlideNgMotion } from './slide-ng-motion';
import { SlideNgSwitch } from './slide-ng-switch';

// Clicks inside a component register after the clicks of the slide's own template; they are numbered in document order anyway.
@Component({
  selector: 'two-steps',
  imports: [SlideNgClick],
  template: '<div id="a" slide-ng-click>A</div><div id="b" slide-ng-click>B</div>',
})
class TwoSteps {}

@Component({
  imports: [SlideNgClick, TwoSteps, SlideNgClicks],
  providers: [ClicksContext],
  template:
    '<two-steps /><div id="c" slide-ng-click>C</div>' +
    '<slide-ng-clicks><ul><li id="i1">1</li><li id="i2">2</li></ul></slide-ng-clicks>' +
    '<div id="d" slide-ng-click>D</div>',
})
class WithList {}

@Component({
  imports: [SlideNgClick, TwoSteps, SlideNgClickGap],
  providers: [ClicksContext],
  template:
    '<two-steps /><div id="c" slide-ng-click>C</div><slide-ng-click-gap size="2" />' +
    '<div id="d" slide-ng-click>D</div>',
})
class WithGap {}

@Component({
  imports: [SlideNgClick, TwoSteps, SlideNgSwitch],
  providers: [ClicksContext, { provide: Nav, useValue: { direction: () => 1 } }],
  template:
    '<two-steps /><div id="c" slide-ng-click>C</div>' +
    '<slide-ng-switch><div at="1">x</div><div at="2">y</div></slide-ng-switch>' +
    '<div id="d" slide-ng-click>D</div>',
})
class WithSwitch {}

@Component({
  imports: [SlideNgClick, TwoSteps, SlideNgMotion],
  providers: [ClicksContext],
  template:
    '<two-steps /><div id="c" slide-ng-click>C</div>' +
    `<div [slide-ng-motion]="{ 'click-6': { y: 3 } }">M</div>`,
})
class WithMotion {}

async function mount(cls: new () => unknown) {
  const fixture = TestBed.createComponent(cls as never) as any;
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const ctx = fixture.debugElement.injector.get(ClicksContext) as ClicksContext;
  const start = (id: string) =>
    root.querySelector(`#${id}`)!.getAttribute('data-slidev-clicks-start');
  return { fixture, root, ctx, start };
}

describe('click numbers in document order, with every kind of click on the slide', () => {
  it('a <slide-ng-clicks> list', async () => {
    const { fixture, root, ctx, start } = await mount(WithList);
    expect(['a', 'b', 'c', 'd'].map(start)).toEqual(['1', '2', '3', '6']);
    expect(ctx.total()).toBe(6);
    const hidden = (id: string) =>
      root.querySelector(`#${id}`)!.classList.contains('slidev-vclick-hidden');
    ctx.setCurrent(4);
    fixture.detectChanges();
    expect([hidden('i1'), hidden('i2')]).toEqual([false, true]);
  });

  it('a <slide-ng-click-gap>', async () => {
    const { ctx, start } = await mount(WithGap);
    expect(['a', 'b', 'c', 'd'].map(start)).toEqual(['1', '2', '3', '6']);
    expect(ctx.total()).toBe(6);
  });

  it('a <slide-ng-switch>', async () => {
    const { ctx, start } = await mount(WithSwitch);
    expect(['a', 'b', 'c', 'd'].map(start)).toEqual(['1', '2', '3', '6']);
    expect(ctx.total()).toBe(6);
  });

  it('a click-N variant of slide-ng-motion keeps its click', async () => {
    const { ctx, start } = await mount(WithMotion);
    expect(['a', 'b', 'c'].map(start)).toEqual(['1', '2', '3']);
    expect(ctx.total()).toBe(6);
  });
});
