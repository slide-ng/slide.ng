// @vitest-environment node
// Every scanner that asks "is this line code?" must agree with CommonMark (marked) on where the code is.
import { marked } from 'marked';
import { extractFences } from './fences.mjs';
import { extractStyles } from './scoped-style.mjs';
import { findDragSites } from './drag-sites.mjs';
import { splitSlots } from './slots.mjs';
import { warnInlineControlFlow } from './emit.mjs';

// A line that each scanner reads as markup outside code.
const MARK: Record<string, string> = {
  fences: 'QQQ',
  styles: '<style>QQQ</style>',
  drag: '<slide-ng-drag pos="QQQ">',
  slots: '::right::',
  flow: 'Status: @if (on) { QQQ',
};
// Whether the scanner took the document's marker line for code.
const inCode: Record<string, (doc: string) => boolean> = {
  fences: (d) => !(extractFences(d) as { markdown: string }).markdown.includes('QQQ'),
  styles: (d) => !(extractStyles(d) as { css: string }).css.includes('QQQ'),
  drag: (d) => findDragSites(d).length === 0,
  slots: (d) => splitSlots(d).length === 1,
  flow: (d) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnInlineControlFlow(d, 1);
    const none = warn.mock.calls.length === 0;
    warn.mockRestore();
    return none;
  },
};

// Is the marker's text inside a code token, for marked?
function markedSaysCode(doc: string) {
  let found = false;
  const walk = (tokens: any[]) =>
    tokens.forEach((t) => {
      if (t.type === 'code' && t.text.includes('QQQ')) found = true;
      if (t.tokens) walk(t.tokens);
      if (t.items) walk(t.items);
    });
  walk(marked.lexer(doc));
  return found;
}

const LINES: Record<string, [string, number, 'open' | 'close']> = {
  O3: ['```ts', 3, 'open'],
  B3: ['```', 3, 'close'],
  O4: ['````md', 4, 'open'],
  B4: ['````', 4, 'close'],
  I3: ['  ```ts', 3, 'open'],
  IB: ['  ```', 3, 'close'],
  TO: ['~~~ts', 3, 'open'],
  TB: ['~~~', 3, 'close'],
};

describe('the scanners agree with markdown on what is code', () => {
  const blocks: Record<string, (m: string) => string[]> = {
    plain: (m) => ['```ts', m, '```'],
    four: (m) => ['````md', m, '````'],
    magic: (m) => ['````md magic-move', '```ts', 'a', '```', '```ts', m, '```', '````'],
    list: (m) => ['- item', '  ```ts', '  ' + m, '  ```'],
    tilde: (m) => ['~~~ts', m, '~~~'],
    quote: (m) => ['> [!NOTE]', '> ```ts', '> ' + m, '> ```'],
  };
  for (const [scanner, mark] of Object.entries(MARK))
    for (const [name, block] of Object.entries(blocks)) {
      it(`${scanner}: a marker in a ${name} block is code, one after it is not`, () => {
        expect(inCode[scanner](block(mark).join('\n') + '\n')).toBe(true);
        const after = [...block('text'), '', mark, '', '```ts', 'x', '```'].join('\n') + '\n';
        expect(inCode[scanner](after)).toBe(false);
      });
    }

  // Every closed sequence of up to 3 fence lines with the marker at every place.
  const kinds = Object.keys(LINES);
  const sequences = (n: number): string[][] =>
    n === 0 ? [[]] : sequences(n - 1).flatMap((s) => kinds.map((k) => [...s, k]));
  const closed = (seq: string[]) => {
    let open: [string, number] | null = null;
    for (const k of seq) {
      const [line, ticks, role] = LINES[k];
      const mark = line.trim()[0];
      if (!open) {
        if (role === 'open') open = [mark, ticks];
      } else if (role === 'close' && mark === open[0] && ticks >= open[1]) open = null;
    }
    return open === null;
  };
  for (const scanner of Object.keys(MARK))
    it(`${scanner}: agrees with marked on every short document`, () => {
      const wrong: string[] = [];
      for (const n of [0, 1, 2, 3])
        for (const seq of sequences(n).filter(closed))
          for (let at = 0; at <= seq.length; at++) {
            const lines = seq.map((k) => LINES[k][0]);
            lines.splice(at, 0, MARK[scanner]);
            const doc = lines.join('\n') + '\n';
            if (inCode[scanner](doc) !== markedSaysCode(doc.replace(MARK[scanner], 'QQQ')))
              wrong.push(lines.join(' | '));
          }
      expect(wrong).toEqual([]);
    });
});
