// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOOLS } from './tools.mjs';

const tool = (name: string) => TOOLS.find((t) => t.name === name)! as any;

describe('get_slide reads inside the deck only', () => {
  const base = mkdtempSync(join(tmpdir(), 'mcp-read-'));
  const root = join(base, 'deck');
  mkdirSync(root);
  writeFileSync(join(base, 'outside.md'), '# Outside secret\n');
  const entry = join(root, 'slides.md');
  const deck = (head: string) =>
    writeFileSync(entry, `---\n${head}title: T\n---\n\n# One\n\n---\nsrc: ../outside.md\n---\n`);
  const ctx = { root, entry };

  it('refuses a slide imported from outside the deck folder', async () => {
    deck('');
    await expect(tool('get_slide').run(ctx, { no: 2 })).rejects.toThrow('allowOutsideRoot: true');
  });
  it('reads it when the deck opts in', async () => {
    deck('allowOutsideRoot: true\n');
    const got = await tool('get_slide').run(ctx, { no: 2 });
    expect(got.markdown).toContain('Outside secret');
  });
});

describe('edit tools called at the same time', () => {
  const root = mkdtempSync(join(tmpdir(), 'mcp-race-'));
  const entry = join(root, 'slides.md');
  const ctx = { root, entry };

  it('both edits are kept, in any number of calls sent without waiting', async () => {
    writeFileSync(entry, '---\ntitle: T\n---\n\n# One\n\n---\n\n# Two\n\n---\n\n# Three\n');
    await Promise.all([
      tool('update_slide').run(ctx, { no: 2, markdown: '# Two\n\nSECOND-EDITED' }),
      tool('update_slide').run(ctx, { no: 3, markdown: '# Three\n\nTHIRD-EDITED' }),
      tool('insert_slide').run(ctx, { after: 1, markdown: '# Inserted' }),
    ]);
    const text = readFileSync(entry, 'utf8');
    expect(text).toContain('SECOND-EDITED');
    expect(text).toContain('THIRD-EDITED');
    expect(text).toContain('# Inserted');
  });
  it('runs through the queue the dev server gives it, so its own writes keep the same order', async () => {
    writeFileSync(entry, '---\ntitle: T\n---\n\n# One\n\n---\n\n# Two\n');
    const order: string[] = [];
    const serial = (job: () => Promise<unknown>) => (order.push('queued'), job());
    await tool('update_slide').run({ ...ctx, serial }, { no: 2, markdown: '# Two\n\nx' });
    await tool('list_slides').run({ ...ctx, serial });
    expect(order).toEqual(['queued']); // only the tools that write wait for the queue
  });
});
