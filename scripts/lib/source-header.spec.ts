// @vitest-environment node
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { slideSource } from './emit.mjs';
import { initHighlighter } from './code/highlighter.mjs';
import { generatedFrom } from './source-header.mjs';

beforeAll(() => initHighlighter({ langs: ['ts'] }));

describe('generatedFrom', () => {
  it('reads a path with spaces from the header the generator writes', () => {
    const root = mkdtempSync(join(tmpdir(), 'header-'));
    mkdirSync(join(root, 'part one'));
    const slide = {
      title: null,
      frontmatter: {},
      content: '# Hi',
      note: undefined,
      source: { filepath: join(root, 'part one/my slides.md'), start: 4, contentStart: 6, end: 9 },
    };
    const text = slideSource(slide, 2, { root });
    expect(text.split('\n')[0]).toMatch(/^\/\/ GENERATED from part one\/my slides\.md:\d+ /);
    expect(generatedFrom(text)).toMatch(/^part one\/my slides\.md:\d+$/);
  });
  it('gives nothing for a file that is not a slide', () => {
    expect(generatedFrom('// GENERATED from slides.md - do not edit\n')).toBeUndefined();
  });
});
