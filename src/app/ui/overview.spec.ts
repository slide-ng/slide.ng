import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Nav } from '../lib/nav';
import { Ui } from '../lib/ui-state';
import { Overview, overviewColumns } from './overview';

describe('overviewColumns', () => {
  // The grid is repeat(auto-fit, minmax(card, 1fr)) with a 32 px gap: n columns hold while n * card + (n - 1) * 32 <= room.
  it('counts a column as soon as it fits, gap included', () => {
    expect(overviewColumns(1628, 300)).toBe(5); // 5 * 300 + 4 * 32 = 1628
    expect(overviewColumns(1627, 300)).toBe(4);
    expect(overviewColumns(300, 300)).toBe(1);
    expect(overviewColumns(631, 300)).toBe(1);
    expect(overviewColumns(632, 300)).toBe(2); // 2 * 300 + 32
  });

  it('is never less than one', () => {
    expect(overviewColumns(100, 300)).toBe(1);
  });
});

describe('Overview', () => {
  const setup = (width: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        Ui,
        { provide: Nav, useValue: { no: signal(1), slides: [], total: 0 } },
      ],
    });
    const ui = TestBed.inject(Ui);
    const fixture = TestBed.createComponent(Overview);
    fixture.detectChanges();
    return { ui, fixture };
  };

  it('tells the arrow keys how wide a row is, and again after the window is resized', () => {
    const { ui, fixture } = setup(1756);
    ui.overview.set(true);
    fixture.detectChanges();
    expect(ui.overviewColumns()).toBe(5);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1400 });
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(ui.overviewColumns()).toBe(3);
  });

  it('takes the columns of the grid when the browser has laid it out', () => {
    const { ui, fixture } = setup(1756);
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) =>
      el.id === 'overview-grid'
        ? ({ gridTemplateColumns: '300px 300px 300px 300px' } as CSSStyleDeclaration)
        : real(el, pseudo),
    );
    ui.overview.set(true);
    fixture.detectChanges();
    expect(ui.overviewColumns()).toBe(4);
  });
});
