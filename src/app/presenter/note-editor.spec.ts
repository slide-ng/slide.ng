import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DevApi } from '../dev/dev-api';
import { noteOf, withNote } from '../dev/note-source';
import { NoteEditor } from './note-editor';

// The note box saves after a pause; the save rebuilds the deck and reloads the page (the old page just stops).
function server(slide: string) {
  const state = {
    raw: slide,
    puts: [] as { raw: string; base: string }[],
    gates: [] as (() => void)[],
  };
  const api = {
    enabled: true,
    get: async () => ({ raw: state.raw }),
    request: (_m: string, _p: string, body: { raw: string; base: string }) =>
      new Promise<number>((resolve) => {
        state.puts.push(body);
        state.gates.push(() => {
          state.raw = body.raw;
          resolve(200);
        });
      }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: DevApi, useValue: api }] });
  return state;
}

async function open(): Promise<ComponentFixture<NoteEditor>> {
  const fixture = TestBed.createComponent(NoteEditor);
  fixture.componentRef.setInput('no', 2);
  fixture.detectChanges();
  await vi.advanceTimersByTimeAsync(0);
  fixture.detectChanges();
  return fixture;
}
function type(fixture: ComponentFixture<NoteEditor>, value: string) {
  const area = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
  area.value = value;
  area.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}
const textOf = (f: ComponentFixture<NoteEditor>) =>
  (f.nativeElement.querySelector('textarea') as HTMLTextAreaElement).value;
const statusOf = (f: ComponentFixture<NoteEditor>) =>
  f.nativeElement.querySelector('#note-editor-status').textContent.trim();
// The page is gone (a reload): its pending save never runs.
const gone = (f: ComponentFixture<NoteEditor>) => {
  const page = f.componentInstance as unknown as { timer?: ReturnType<typeof setTimeout> };
  clearTimeout(page.timer);
  page.timer = undefined;
};

describe('the presenter note box', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('writes the text typed while a save was going out, after the page reloads', async () => {
    const srv = server('# Two\n');
    const first = await open();
    type(first, 'a');
    await vi.advanceTimersByTimeAsync(500);
    expect(srv.puts).toHaveLength(1);
    type(first, 'ab'); // typed after the request left
    srv.gates[0](); // the server answers; the deck rebuilds and the page reloads
    await vi.advanceTimersByTimeAsync(0);
    gone(first);

    const second = await open();
    expect(textOf(second)).toBe('ab');
    await vi.advanceTimersByTimeAsync(600);
    expect(srv.puts).toHaveLength(2);
    expect(noteOf(srv.puts[1].raw)).toBe('ab');
    expect(srv.puts[1].base).toBe(withNote('# Two\n', 'a'));
  });

  it('does not write a kept text over a note that someone else changed meanwhile', async () => {
    const srv = server('# Two\n');
    const first = await open();
    type(first, 'a');
    await vi.advanceTimersByTimeAsync(500);
    type(first, 'ab');
    srv.gates[0]();
    await vi.advanceTimersByTimeAsync(0);
    gone(first);
    srv.raw = withNote('# Two\n', 'written elsewhere');

    const second = await open();
    expect(textOf(second)).toBe('written elsewhere');
    await vi.advanceTimersByTimeAsync(1000);
    expect(srv.puts).toHaveLength(1);
  });

  it('still says "saving" when the answer comes while more was typed', async () => {
    const srv = server('# Two\n');
    const first = await open();
    type(first, 'a');
    await vi.advanceTimersByTimeAsync(500);
    type(first, 'ab');
    srv.gates[0]();
    await vi.advanceTimersByTimeAsync(0);
    first.detectChanges();
    expect(statusOf(first)).toBe('Saving...');
    gone(first);
  });
});
