// @vitest-environment node
// A write of slides.md that is based on text read earlier must not replace a save made in between.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig } from './config.mjs';
import { readSlide, writeDrag, writeNote, writeSlide } from './slides-write.mjs';

const SLIDES = '---\ntitle: T\n---\n\n# One\n\n<img slide-ng-drag="[1,2,3,4]">\n\n---\n\n# Two\n';

// The deck's own setup/preparser runs each time the deck is parsed, so a test can act at a chosen parse: the person's editor
// saves slides.md at the second one, after the write has read the text it is based on and while it is being checked.
const between = globalThis as unknown as { slideNgParses: number; slideNgBetween?: () => void };
const setup = () => {
  const root = mkdtempSync(join(tmpdir(), 'slide-ng-write-'));
  const file = join(root, 'slides.md');
  writeFileSync(file, SLIDES);
  mkdirSync(join(root, 'setup'));
  writeFileSync(
    join(root, 'setup/preparser.mjs'),
    'export default () => (globalThis.slideNgParses++ === 1 && globalThis.slideNgBetween?.(), []);\n',
  );
  between.slideNgParses = 0;
  between.slideNgBetween = undefined;
  return { ctx: readConfig({ SLIDE_NG_TOKEN: 't' }, root), file };
};

describe('a write that the person saved over meanwhile', () => {
  it('is refused (409) and leaves the person text, for the side editor, a note and a drag', async () => {
    const { ctx, file } = setup();
    const edited = `${SLIDES}\n---\n\n# Three, typed in the editor\n`;
    const writes = [
      () => writeSlide(ctx, 2, '\n# Two\n\nedited', undefined, undefined),
      () => writeNote(ctx, 2, 'a note', undefined, undefined),
      () => writeDrag(ctx, 1, 0, '5,6,7,8', undefined, undefined),
    ];
    for (const write of writes) {
      writeFileSync(file, SLIDES);
      between.slideNgParses = 0;
      between.slideNgBetween = () => writeFileSync(file, edited);
      await expect(write()).rejects.toMatchObject({ status: 409 });
      expect(readFileSync(file, 'utf8')).toBe(edited);
    }
  });
  it('is written when nothing changed meanwhile', async () => {
    const { ctx, file } = setup();
    await writeNote(ctx, 2, 'a note', undefined, undefined);
    expect(readFileSync(file, 'utf8')).toContain('a note');
  });
});

describe('writeDrag with base', () => {
  it('writes when the slide is the one the page read, and refuses (409) when it is another', async () => {
    const { ctx, file } = setup();
    const base = await readSlide(ctx, 1, undefined);
    await writeDrag(ctx, 1, 0, '5,6,7,8', base, undefined);
    expect(readFileSync(file, 'utf8')).toContain('[5,6,7,8]');
    await expect(writeDrag(ctx, 1, 0, '9,9,9,9', base, undefined)).rejects.toMatchObject({
      status: 409,
    });
    expect(readFileSync(file, 'utf8')).toContain('[5,6,7,8]');
  });
});
