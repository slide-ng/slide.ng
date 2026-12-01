import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd().replace(/\/$/, '');
const read = (path: string) => readFileSync(join(REPO, path), 'utf8');
const pkg = JSON.parse(read('package.json'));

describe('statements about the project that the files can check', () => {
  it('SECURITY.md supports the major version the package is at', () => {
    const major = String(pkg.version).split('.')[0];
    expect(read('SECURITY.md')).toContain(`latest ${major}.x release`);
  });
  it('no document calls the package private while package.json says nothing of the kind', () => {
    expect(pkg.private).toBeUndefined();
    expect(read('AGENTS.md')).not.toMatch(/package is private/i);
    expect(read('docs/DECISIONS.md')).not.toContain('The package stays `private: true`');
  });
  it('the commands table of CONTRIBUTING.md has no gap', () => {
    const lines = read('CONTRIBUTING.md').split('\n');
    const rows = lines.map((line, i) => (/^\| `npm /.test(line) ? i : -1)).filter((i) => i >= 0);
    expect(rows.length).toBeGreaterThan(5);
    expect(rows[rows.length - 1] - rows[0]).toBe(rows.length - 1);
  });
  // Inside a ```md fence Prettier formats the ts and joins `~~~` to the next line, so the example sits in a `text` fence.
  it('the {monaco-diff} example of SYNTAX.md has the separator on a line of its own', () => {
    const start = read('docs/SYNTAX.md').indexOf('{monaco-diff}');
    expect(read('docs/SYNTAX.md').slice(start, start + 200)).toMatch(/\n~~~\n/);
  });
});

describe('the .gitignore of a new deck', () => {
  const ignored = (path: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'slide-ng-ignore-'));
    cpSync(join(REPO, 'template/_gitignore'), join(dir, '.gitignore'));
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), 'x');
    spawnSync('git', ['init', '-q'], { cwd: dir });
    return spawnSync('git', ['check-ignore', '-q', path], { cwd: dir }).status === 0;
  };
  it('keeps the drawings that `drawings.persist` writes', () => {
    expect(ignored('.slide-ng/drawings/1.svg')).toBe(false);
  });
  it('still ignores what the commands write into .slide-ng', () => {
    for (const path of [
      '.slide-ng/app/x',
      '.slide-ng/app-build/x',
      '.slide-ng/build/x',
      '.slide-ng/export-build/x',
      '.slide-ng/dev.lock',
      '.slide-ng/app-build.lock',
      '.slide-ng/app-export.lock.guard',
      '.slide-ng/monaco-files.json',
    ])
      expect(ignored(path), path).toBe(true);
  });
});
