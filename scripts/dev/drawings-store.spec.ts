// @vitest-environment node
// Drawings are written inside the deck's own `.slide-ng/drawings` folder, never through a link.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeDrawing } from './drawings-store.mjs';

const SHAPE = '<path d="M0 0L10 10" stroke="red"/>';
const size = { width: 100, height: 100 };
const scratch = () => ({
  deck: mkdtempSync(join(tmpdir(), 'slide-ng-drawdeck-')),
  victim: mkdtempSync(join(tmpdir(), 'slide-ng-drawvictim-')),
});

describe('writeDrawing and links', () => {
  it('does not write through a linked drawing file', () => {
    const { deck, victim } = scratch();
    mkdirSync(join(deck, '.slide-ng/drawings'), { recursive: true });
    writeFileSync(join(victim, 'precious.txt'), 'keep');
    symlinkSync(join(victim, 'precious.txt'), join(deck, '.slide-ng/drawings/1.svg'));
    expect(() => writeDrawing({ root: deck }, 1, SHAPE, 1, size)).toThrow(/403|link/i);
    expect(readFileSync(join(victim, 'precious.txt'), 'utf8')).toBe('keep');
  });
  it('does not write or delete in a folder that `drawings` links to', () => {
    const { deck, victim } = scratch();
    mkdirSync(join(deck, '.slide-ng'));
    writeFileSync(join(victim, '1.svg'), 'keep');
    symlinkSync(victim, join(deck, '.slide-ng/drawings'));
    expect(() => writeDrawing({ root: deck }, 2, SHAPE, 2, size)).toThrow();
    expect(() => writeDrawing({ root: deck }, 1, '', 2, size)).toThrow();
    expect(readdirSync(victim)).toEqual(['1.svg']);
    expect(readFileSync(join(victim, '1.svg'), 'utf8')).toBe('keep');
  });
  it('still writes and deletes in a real folder', () => {
    const { deck } = scratch();
    writeDrawing({ root: deck }, 1, SHAPE, 1, size);
    const file = join(deck, '.slide-ng/drawings/1.svg');
    expect(readFileSync(file, 'utf8')).toContain('<path d="M0 0L10 10"');
    writeDrawing({ root: deck }, 1, '', 1, size);
    expect(existsSync(file)).toBe(false);
  });
});
