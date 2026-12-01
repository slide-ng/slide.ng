import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Dark } from '../lib/dark';
import { MERMAID_RENDERER } from '../setup/tokens';
import { Mermaid } from './mermaid';

describe('Mermaid', () => {
  it('draws a diagram that works after one that failed, and clears the export marker', async () => {
    const renderer = async (code: string) => {
      if (code === 'bad') throw new Error('cannot draw');
      return `<svg id="drawn" viewBox="0 0 10 10"><text>${code}</text></svg>`;
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        { provide: MERMAID_RENDERER, useValue: [() => renderer] },
        { provide: Dark, useValue: { isDark: () => false } },
      ],
    });
    const fixture = TestBed.createComponent(Mermaid);
    const host = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      for (let i = 0; i < 5; i++) {
        await fixture.whenStable();
        await new Promise((r) => setTimeout(r));
      }
    };
    fixture.componentRef.setInput('code', 'bad');
    await settle();
    expect(host.querySelector('.mermaid-error')).not.toBeNull();
    expect(host.getAttribute('data-slide-ng-waitfor')).toBeNull();

    fixture.componentRef.setInput('code', 'good');
    await settle();
    expect(host.querySelector('.mermaid > svg#drawn')?.textContent).toBe('good');
    expect(host.getAttribute('data-slide-ng-waitfor')).toBeNull();
    warn.mockRestore();
  });

  it('shows the error box when the renderer resolves to something else than a string', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        { provide: MERMAID_RENDERER, useValue: [() => async () => undefined] },
        { provide: Dark, useValue: { isDark: () => false } },
      ],
    });
    const fixture = TestBed.createComponent(Mermaid);
    const host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('code', 'graph TD; nothing-->here');
    for (let i = 0; i < 5; i++) {
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
    }
    expect(host.querySelector('.mermaid-error')?.textContent).toContain('SVG string');
    expect(host.querySelector('.mermaid')).toBeNull();
    expect(host.getAttribute('data-slide-ng-waitfor')).toBeNull();
    warn.mockRestore();
  });

  it('keeps the newer cached drawing when an older drawing ends later', async () => {
    const dark = signal(false);
    const gates: Array<() => void> = [];
    const renderer = (code: string, config: Record<string, unknown>) => {
      const svg = `<svg viewBox="0 0 10 10"><text>${code}|${config['theme']}</text></svg>`;
      if (config['theme'] === 'dark') return new Promise<string>((r) => gates.push(() => r(svg)));
      return Promise.resolve(svg);
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: MERMAID_RENDERER, useValue: [() => renderer] },
        { provide: Dark, useValue: { isDark: dark } },
      ],
    });
    const settle = async (f: { whenStable(): Promise<unknown> }) => {
      for (let i = 0; i < 5; i++) {
        await f.whenStable();
        await new Promise((r) => setTimeout(r));
      }
    };
    // Another instance (a thumbnail) draws the light version first, so it is cached.
    const thumb = TestBed.createComponent(Mermaid);
    thumb.componentRef.setInput('code', 'graph TD; theme-order');
    await settle(thumb);
    dark.set(true);
    const main = TestBed.createComponent(Mermaid);
    main.componentRef.setInput('code', 'graph TD; theme-order');
    await settle(main);
    dark.set(false);
    await settle(main);
    const host = main.nativeElement as HTMLElement;
    expect(host.textContent).toContain('default');

    // Every dark drawing ends after the light one was shown.
    for (let i = 0; i < 3; i++) {
      gates.splice(0).forEach((open) => open());
      await settle(main);
    }
    expect(host.textContent).toContain('default');
    expect(host.textContent).not.toContain('dark');
  });
});
