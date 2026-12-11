import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { SLIDES } from '../../slides/generated';
import { Dark } from '../lib/dark';
import { NoteStore } from './note-store';
import { NotesEditPage, typeKeys } from './notes-edit-page';
import { notesToText } from './notes-text';

const keys = (...list: string[]) => list.map((key) => ({ key, ctrl: false }));

describe('typeKeys', () => {
  it('types the keys kept during a reload at the caret', () => {
    expect(typeKeys('tyslow', 2, 2, keys('p', 'e', 'd', '-'))).toEqual({
      text: 'typed-slow',
      caret: 6,
    });
    expect(typeKeys('ab', 2, 2, keys('Enter', 'c'))).toEqual({ text: 'ab\nc', caret: 4 });
  });

  it('replaces a selection and deletes with Backspace and Delete', () => {
    expect(typeKeys('hello world', 0, 5, keys('H', 'i'))).toEqual({ text: 'Hi world', caret: 2 });
    expect(typeKeys('abc', 2, 2, keys('Backspace', 'Delete'))).toEqual({ text: 'a', caret: 1 });
    expect(typeKeys('abc', 0, 3, keys('Backspace'))).toEqual({ text: '', caret: 0 });
    expect(typeKeys('', 0, 0, keys('Backspace'))).toEqual({ text: '', caret: 0 });
  });

  it('skips shortcuts and keys that type nothing', () => {
    expect(
      typeKeys('a', 1, 1, [
        { key: 'z', ctrl: true },
        { key: 'Shift', ctrl: false },
        { key: 'ArrowLeft', ctrl: false },
        { key: 'é', ctrl: false },
      ]),
    ).toEqual({ text: 'aé', caret: 2 });
  });
});

// /notes-edit reloads after its own save (the deck is rebuilt). For 15 s the page keeps what was typed (sessionStorage) and
// writes it again after the reload, but only the notes that the file still has as the page last knew them.
describe('/notes-edit draft after a reload', () => {
  const was = Array.from({ length: SLIDES.length }, (_, i) => `note ${i + 1}`);
  const NEW = 'NEW note 2 written by the presenter page';

  async function reload(draft: { text: string[]; saved: string[] }, onDisk: string[]) {
    vi.useFakeTimers();
    sessionStorage.setItem(
      'slide-ng-notes-draft',
      JSON.stringify({
        text: notesToText(draft.text),
        start: 0,
        end: 0,
        at: Date.now() - 5000,
        saved: draft.saved,
      }),
    );
    const saved: [number, string, string][] = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Dark, useValue: {} },
        {
          provide: NoteStore,
          useValue: {
            load: async () => onDisk,
            save: async (no: number, note: string, base: string) => (
              saved.push([no, note, base]),
              200
            ),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(NotesEditPage);
    await vi.advanceTimersByTimeAsync(2000);
    const page = fixture.componentInstance as unknown as { text(): string; status(): string };
    return { saved, text: page.text(), status: page.status() };
  }
  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('does not write an old note over a note that another editor changed meanwhile', async () => {
    const onDisk = [...was];
    onDisk[1] = NEW;
    const r = await reload({ text: was, saved: was }, onDisk);
    expect(r.saved).toEqual([]);
    expect(r.text).toBe(notesToText(onDisk));
  });

  it('writes what was typed after the last save, against the note the file has now', async () => {
    const typed = [...was];
    typed[2] = 'typed after the save';
    const r = await reload({ text: typed, saved: was }, was);
    expect(r.saved).toEqual([[3, 'typed after the save', 'note 3']]);
  });

  it('keeps the file note and says so when both the file and the draft changed the same note', async () => {
    const typed = [...was];
    typed[1] = 'typed here';
    const onDisk = [...was];
    onDisk[1] = NEW;
    const r = await reload({ text: typed, saved: was }, onDisk);
    expect(r.saved).toEqual([]);
    expect(r.text).toBe(notesToText(onDisk));
    expect(r.status).toBe('conflict');
  });

  it('writes the note typed in another slide next to a changed one', async () => {
    const typed = [...was];
    typed[3] = 'typed after the save';
    const onDisk = [...was];
    onDisk[1] = NEW;
    const r = await reload({ text: typed, saved: was }, onDisk);
    expect(r.saved).toEqual([[4, 'typed after the save', 'note 4']]);
  });
});
