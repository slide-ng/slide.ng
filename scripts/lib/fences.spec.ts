import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractFences as extract, maskCode } from './fences.mjs';

// The generator is plain JS, so the fence list is loosely typed here.
const extractFences = (md: string, ctx?: object) =>
  extract(md, ctx) as { markdown: string; fences: any[] };

describe('extractFences', () => {
  it('replaces a fence by a placeholder and keeps its info and code', () => {
    const { markdown, fences } = extractFences('before\n```ts {1}\nconst a = 1;\n```\nafter');
    expect(markdown).toContain('NGFENCE0X');
    expect(markdown).not.toContain('const a');
    expect(fences).toEqual([{ ticks: 3, info: 'ts {1}', code: 'const a = 1;' }]);
  });
  it('keeps a shorter fence inside a longer one (magic-move)', () => {
    const { fences } = extractFences('````md magic-move\n```js\na\n```\n```js\nb\n```\n````');
    expect(fences).toHaveLength(1);
    expect(fences[0].ticks).toBe(4);
    expect(fences[0].code).toBe('```js\na\n```\n```js\nb\n```');
  });
  it('collects the fences of a ::code-group', () => {
    const { markdown, fences } = extractFences(
      '::code-group\n\n```sh [npm]\na\n```\n\n```sh [yarn]\nb\n```\n\n::\ntext',
    );
    expect(fences).toHaveLength(1);
    expect(fences[0].group.map((f: { info: string }) => f.info)).toEqual(['sh [npm]', 'sh [yarn]']);
    expect(markdown).toContain('text');
  });
  it('does not look for snippets inside a fence', () => {
    const { fences } = extractFences('```md\n<<< ./nope.ts\n```');
    expect(fences[0].code).toBe('<<< ./nope.ts');
  });
  it('turns a snippet line into a fence, and reports a missing file', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fences } = extractFences('<<< ./nope.ts', { file: '/x/slides.md', root: '/x' });
    expect(fences[0].code).toContain('Code snippet not found');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('stops the build for a snippet outside the deck, unless the deck opts in', () => {
    const ctx = { file: '/x/slides.md', root: '/x' };
    expect(() => extractFences('<<< /etc/hostname', ctx)).toThrow('allowOutsideRoot: true');
    expect(() => extractFences('<<< ../../etc/hostname', ctx)).toThrow('outside the deck');
    const { fences } = extractFences('<<< /etc/hostname', { ...ctx, allowOutsideRoot: true });
    expect(fences[0].code.length).toBeGreaterThan(0);
  });
});

describe('the missing snippet warning', () => {
  it('names the slide and the file and line of the <<<', () => {
    const root = mkdtempSync(join(tmpdir(), 'fences-'));
    mkdirSync(join(root, 'parts'));
    const file = join(root, 'parts', 'a.md');
    writeFileSync(file, '# A\n\ntext\n\n<<< ./nope.ts\n');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    extractFences('# A\n\ntext\n\n<<< ./nope.ts', { file, root, slide: { no: 7 } });
    expect(warn.mock.calls[0][0]).toMatch(
      /^\[slides\] slide 7 \(parts\/a\.md:5\): Code snippet not found/,
    );
    warn.mockRestore();
    rmSync(root, { recursive: true });
  });
  it('names the line in its own slide when an earlier slide has the same snippet line', () => {
    const root = mkdtempSync(join(tmpdir(), 'fences-'));
    const file = join(root, 'slides.md');
    writeFileSync(file, '# A\n\n<<< ./nope.ts\n\n---\n\n# B\n\n<<< ./nope.ts\n');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const source = { filepath: file, contentStart: 5, end: 9 };
    extractFences('# B\n\n<<< ./nope.ts', { file, root, slide: { no: 2, source } });
    expect(warn.mock.calls[0][0]).toMatch(/^\[slides\] slide 2 \(slides\.md:9\): /);
    warn.mockRestore();
    rmSync(root, { recursive: true });
  });
});

describe('extractFences: the one reader of code regions', () => {
  it('reads ~~~ fences, closed only by tildes', () => {
    const { markdown, fences } = extractFences('a\n~~~ts\n{{ a }}\n```\n~~~\nb');
    expect(fences).toEqual([{ ticks: 3, info: 'ts', code: '{{ a }}\n```' }]);
    expect(markdown).toBe('a\n\nNGFENCE0X\n\nb');
  });
  it('does not close a fence with a shorter or other mark', () => {
    expect(extractFences('````md\n```\n~~~\n````').fences[0].code).toBe('```\n~~~');
  });
  it('reads a fence in a blockquote and keeps the quote on the placeholder', () => {
    const { markdown, fences } = extractFences(
      '> [!NOTE]\n> Use:\n>\n> ```ts\n> const a = 1;\n> ```\n\nafter',
    );
    expect(fences).toEqual([{ ticks: 3, info: 'ts', code: 'const a = 1;' }]);
    expect(markdown).toContain('>\n> NGFENCE0X\n>');
    expect(markdown).toContain('after');
  });
  it('ends a quoted fence at the first line that leaves the quote', () => {
    const { markdown, fences } = extractFences('> ```ts\n> a\nplain text');
    expect(fences[0].code).toBe('a');
    expect(markdown).toContain('plain text');
  });
  it('does not take a line that starts with an inline ``` span for a fence', () => {
    const { markdown, fences } = extractFences('``` js ``` hello\n\ntext');
    expect(fences).toEqual([]);
    expect(markdown).toContain('text');
  });
  it('warns about a ::code-group that is never closed and keeps the text after it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { markdown, fences } = extractFences('::code-group\n```sh\na\n```\ntext');
    expect(fences).toHaveLength(1);
    expect(markdown).toContain('text');
    expect(warn.mock.calls[0][0]).toContain('::code-group is never closed');
    warn.mockRestore();
  });
});

describe('maskCode', () => {
  it('blanks fences of every kind and inline code, keeping every offset', () => {
    const md = [
      '```ts',
      'a',
      '```',
      '~~~',
      'b',
      '~~~',
      '  ```',
      '  c',
      '  ```',
      '> ```',
      '> d',
      '> ```',
      '````md',
      '```',
      'e',
      '```',
      '````',
      'keep `x` keep',
    ].join('\n');
    const masked = maskCode(md);
    expect(masked).toHaveLength(md.length);
    expect(masked.split('\n').map((l: string) => l.trim())).toEqual([
      ...Array(17).fill(''),
      'keep     keep',
    ]);
  });
  it('can leave inline code alone', () => {
    expect(maskCode('a `b` c', { inline: false })).toBe('a `b` c');
  });
  it('treats an unclosed fence as code up to the end', () => {
    expect(maskCode('x\n```\ny').trim()).toBe('x');
  });
});
