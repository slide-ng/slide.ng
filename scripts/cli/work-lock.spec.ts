// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCommand } from './build.mjs';
import { exportCommand } from './export.mjs';

// A deck folder whose working copy is held by another running process (this process's parent stands in for it).
const heldDeck = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'worklock-'));
  writeFileSync(join(dir, 'slides.md'), '# One\n');
  mkdirSync(join(dir, '.slide-ng'));
  writeFileSync(join(dir, '.slide-ng', `${name}.lock`), JSON.stringify({ pid: process.ppid }));
  return { dir, entry: join(dir, 'slides.md') };
};

describe('build and export hold the working copy', () => {
  it('a build refuses while another build of the deck runs, before it touches the copy', async () => {
    const { dir, entry } = heldDeck('app-build');
    await expect(buildCommand([entry, '--out', join(dir, 'out')])).rejects.toThrow(
      /a build already runs for this deck/,
    );
  });
  it('an export refuses while another export of the deck runs', async () => {
    const { dir, entry } = heldDeck('app-export');
    await expect(exportCommand([entry, '-o', join(dir, 'x.pdf')])).rejects.toThrow(
      /an export already runs for this deck/,
    );
  });
});
