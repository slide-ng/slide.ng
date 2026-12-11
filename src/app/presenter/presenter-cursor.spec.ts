import { TestBed } from '@angular/core/testing';
import { Nav } from '../lib/nav';
import { SyncState } from '../sync/sync-state';
import { PresenterCursor } from './presenter-cursor';

// The presenter page shares its mouse; when the page closes or the component goes, the audience must not keep the cursor.
function presenterPage() {
  TestBed.configureTestingModule({
    providers: [{ provide: Nav, useValue: { isPresenter: true } }],
  });
  const fixture = TestBed.createComponent(PresenterCursor);
  const page = fixture.componentInstance as unknown as {
    focused: { set(v: boolean): void };
    mouse: { set(v: { x: number; y: number } | null): void };
  };
  page.focused.set(true);
  page.mouse.set({ x: 40, y: 50 });
  fixture.detectChanges();
  TestBed.tick();
  return { fixture, shared: () => TestBed.inject(SyncState).shared().cursor };
}

describe('the presenter cursor', () => {
  beforeEach(() => localStorage.clear());

  it('is shared while the mouse is over the slide', () => {
    const { shared } = presenterPage();
    expect(shared()).toEqual({ x: 40, y: 50, style: 'cursor' });
  });

  it('is taken back when the page is closed', () => {
    const { shared } = presenterPage();
    window.dispatchEvent(new Event('pagehide'));
    expect(shared()).toBeNull();
  });

  it('is taken back when the component goes (the presenter page is left)', () => {
    const { fixture, shared } = presenterPage();
    fixture.destroy();
    expect(shared()).toBeNull();
  });
});
