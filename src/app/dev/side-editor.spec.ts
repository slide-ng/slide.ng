import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Nav } from '../lib/nav';
import { DevApi } from './dev-api';
import { SideEditor } from './side-editor';
import { SideEditorState } from './side-editor-state';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// A DevApi whose answers are held until the test lets them go.
function setup() {
  const no = signal(3);
  const gets: Array<{ no: number; resolve: (v: { raw: string } | null) => void }> = [];
  const puts: Array<{ body: { raw: string; base: string }; resolve: (s: number) => void }> = [];
  const api = {
    get: (path: string) =>
      new Promise((resolve) =>
        gets.push({ no: Number(/slides\/(\d+)/.exec(path)![1]), resolve: resolve as never }),
      ),
    request: (_m: string, _p: string, body: { raw: string; base: string }) =>
      new Promise<number>((resolve) => puts.push({ body, resolve })),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: Nav, useValue: { no } },
      { provide: DevApi, useValue: api },
      {
        provide: SideEditorState,
        useValue: { isOpen: () => true, available: signal(true), toggle() {}, width: 420 },
      },
    ],
  });
  const fixture = TestBed.createComponent(SideEditor);
  fixture.detectChanges();
  const inst = fixture.componentInstance as unknown as {
    status(): string;
    text(): string;
    edit(v: string): void;
  };
  return { no, gets, puts, fixture, inst };
}

describe('SideEditor', () => {
  afterEach(() => vi.useRealTimers());

  it('leaves loading when the slide on screen is the one it already shows', async () => {
    const { no, gets, fixture, inst } = setup();
    await tick();
    gets[0].resolve({ raw: '# three' });
    await tick();
    no.set(4);
    fixture.detectChanges();
    await tick();
    no.set(3);
    fixture.detectChanges();
    await tick();
    gets[1].resolve({ raw: '# four' });
    await tick();
    // The editor shows slide 3 again: it loads it again and does not stay in "loading".
    const last = gets[gets.length - 1];
    expect(last.no).toBe(3);
    last.resolve({ raw: '# three' });
    await tick();
    fixture.detectChanges();
    expect(inst.status()).toBe('saved');
    expect(inst.text()).toBe('# three');
    expect((fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement).disabled).toBe(
      false,
    );
  });

  it('sends the next save only after the first one is answered', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { gets, puts, fixture, inst } = setup();
    await vi.advanceTimersByTimeAsync(1);
    gets[0].resolve({ raw: 'A' });
    await vi.advanceTimersByTimeAsync(1);
    fixture.detectChanges();
    inst.edit('AB');
    await vi.advanceTimersByTimeAsync(600);
    expect(puts.map((p) => p.body)).toEqual([{ raw: 'AB', base: 'A' }]);
    inst.edit('ABC');
    await vi.advanceTimersByTimeAsync(600);
    expect(puts.length).toBe(1);
    puts[0].resolve(200);
    await vi.advanceTimersByTimeAsync(1);
    expect(puts.map((p) => p.body)).toEqual([
      { raw: 'AB', base: 'A' },
      { raw: 'ABC', base: 'AB' },
    ]);
    puts[1].resolve(200);
    await vi.advanceTimersByTimeAsync(1);
    expect(inst.status()).toBe('saved');
  });

  it('does not say saved while a newer change waits to be written', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { gets, puts, fixture, inst } = setup();
    await vi.advanceTimersByTimeAsync(1);
    gets[0].resolve({ raw: 'A' });
    await vi.advanceTimersByTimeAsync(1);
    fixture.detectChanges();
    inst.edit('AB');
    await vi.advanceTimersByTimeAsync(600);
    inst.edit('ABC');
    puts[0].resolve(200);
    await vi.advanceTimersByTimeAsync(1);
    expect(inst.status()).toBe('saving');
  });

  it('takes the base of a slide from its own load, not from the answer of the slide before', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { no, gets, puts, fixture, inst } = setup();
    await vi.advanceTimersByTimeAsync(1);
    gets[0].resolve({ raw: 'three' });
    await vi.advanceTimersByTimeAsync(1);
    inst.edit('three!');
    await vi.advanceTimersByTimeAsync(600);
    expect(puts.length).toBe(1);
    no.set(4);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(1);
    // Slide 4 is read only after the write of slide 3 is answered.
    expect(gets.length).toBe(1);
    puts[0].resolve(200);
    await vi.advanceTimersByTimeAsync(1);
    expect(gets.length).toBe(2);
    gets[1].resolve({ raw: 'four' });
    await vi.advanceTimersByTimeAsync(1);
    inst.edit('four!');
    await vi.advanceTimersByTimeAsync(600);
    expect(puts[1].body).toEqual({ raw: 'four!', base: 'four' });
  });
});
