// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// app-root.mjs finds this package from where the file is, so it runs from disk in a process of its own (a test bundle is
// somewhere else). `script` is the body of an async function with `app` (app-root.mjs), `fs`, `deck` and `path` in reach.
const decks: string[] = [];
const deck = () => {
  const dir = mkdtempSync(join(tmpdir(), 'approot-'));
  decks.push(dir);
  return dir;
};
afterEach(() => decks.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const inChild = (dir: string, script: string) => {
  const root = join(process.cwd(), 'scripts/cli');
  const code = `
    import * as app from ${JSON.stringify(join(root, 'app-root.mjs'))};
    import { packageRoot } from ${JSON.stringify(join(root, 'package-root.mjs'))};
    import * as fs from 'node:fs';
    import * as path from 'node:path';
    const deck = ${JSON.stringify(dir)};
    const result = await (async () => { ${script} })();
    console.log(JSON.stringify(result));`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8',
  });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout);
};

describe('prepareApp', () => {
  it('links the packages of this install into the working copy', () => {
    const { link, modules } = inChild(
      deck(),
      `const root = app.prepareApp(path.join(deck, 'slides.md'));
       return { link: fs.lstatSync(path.join(root, 'node_modules')).isSymbolicLink(), modules: fs.readlinkSync(path.join(root, 'node_modules')) };`,
    );
    expect(link).toBe(true);
    expect(modules).toContain('node_modules');
  });
  it('replaces a dangling node_modules link left by an earlier run', () => {
    const { threw, now, first } = inChild(
      deck(),
      `const entry = path.join(deck, 'slides.md');
       const link = path.join(app.prepareApp(entry), 'node_modules');
       const first = fs.readlinkSync(link);
       fs.rmSync(link);
       fs.symlinkSync(path.join(deck, 'gone'), link, 'dir');
       let threw = null;
       try { app.prepareApp(entry); } catch (e) { threw = e.message; }
       return { threw, first, now: fs.readlinkSync(link) };`,
    );
    expect(threw).toBeNull();
    expect(now).toBe(first);
  });
  it('points a link to another install back at this one', () => {
    const { now, first } = inChild(
      deck(),
      `const entry = path.join(deck, 'slides.md');
       const link = path.join(app.prepareApp(entry), 'node_modules');
       const first = fs.readlinkSync(link);
       fs.rmSync(link);
       fs.symlinkSync(deck, link, 'dir');
       app.prepareApp(entry);
       return { first, now: fs.readlinkSync(link) };`,
    );
    expect(now).toBe(first);
  });
});

describe('lockDirFor', () => {
  it('is one folder for decks inside this package, which share its app', () => {
    const { a, b, expected } = inChild(
      deck(),
      `return {
         a: app.lockDirFor(path.join(packageRoot, 'examples/a/slides.md')),
         b: app.lockDirFor(path.join(packageRoot, 'tests/b/slides.md')),
         expected: path.join(packageRoot, '.slide-ng'),
       };`,
    );
    expect(a).toBe(b);
    expect(a).toBe(expected);
  });
  it('is the deck own folder for a deck outside, which has a working copy of its own', () => {
    const one = deck();
    const two = deck();
    const { a, b } = inChild(
      one,
      `return {
         a: app.lockDirFor(path.join(deck, 'slides.md')),
         b: app.lockDirFor(path.join(${JSON.stringify(two)}, 'slides.md')),
       };`,
    );
    expect(a).toBe(join(one, '.slide-ng'));
    expect(b).toBe(join(two, '.slide-ng'));
  });
});
