// @vitest-environment node
// An edit that was built from text read earlier is not written over a save made while it was checked.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOOLS } from './tools.mjs';

const tool = (name: string) => TOOLS.find((t) => t.name === name)! as any;
const DECK = '---\ntitle: T\n---\n\n# One\n\n---\n\n# Two\n\n---\n\n# Three\n';

// The deck's own setup/preparser runs each time the deck is parsed, so a test can act at a chosen parse: the person's editor
// saves slides.md at the second one, after the tool has read the text its edit is based on and while it is being checked.
const between = globalThis as unknown as { slideNgParses: number; slideNgBetween?: () => void };

describe('an edit tool and a save made meanwhile', () => {
  const root = mkdtempSync(join(tmpdir(), 'mcp-cas-'));
  const entry = join(root, 'slides.md');
  mkdirSync(join(root, 'setup'));
  writeFileSync(
    join(root, 'setup/preparser.mjs'),
    'export default () => (globalThis.slideNgParses++ === 1 && globalThis.slideNgBetween?.(), []);\n',
  );
  const ctx = { root, entry };
  const calls: [string, Record<string, unknown>][] = [
    ['update_slide', { no: 2, markdown: '# Two\n\nedited' }],
    ['insert_slide', { after: 1, markdown: '# Inserted' }],
    ['remove_slide', { no: 3 }],
    ['move_slide', { from: 2, to: 3 }],
  ];

  it.each(calls)('%s refuses and leaves the saved text', async (name, args) => {
    writeFileSync(entry, DECK);
    const saved = `${DECK}\n---\n\n# Typed in the editor\n`;
    between.slideNgParses = 0;
    between.slideNgBetween = () => writeFileSync(entry, saved);
    await expect(tool(name).run(ctx, args)).rejects.toThrow(/changed/);
    expect(readFileSync(entry, 'utf8')).toBe(saved);
  });
  it('writes when nothing changed meanwhile', async () => {
    writeFileSync(entry, DECK);
    await tool('update_slide').run(ctx, { no: 2, markdown: '# Two\n\nedited' });
    expect(readFileSync(entry, 'utf8')).toContain('edited');
  });
});
