// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(__dirname, '..');
const env: Record<string, string | undefined> = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
};
delete env['GIT_DIR'];
delete env['GIT_INDEX_FILE'];

function git(cwd: string, ...args: string[]) {
  return execFileSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

// A throwaway repository that runs the repository's own hooks and its Prettier.
function hookedRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'hooks-'));
  git(dir, 'init', '-q');
  for (const [key, value] of [
    ['user.name', 'Test'],
    ['user.email', 'test@example.com'],
    ['commit.gpgsign', 'false'],
    ['core.hooksPath', join(repoRoot, '.githooks')],
  ]) {
    git(dir, 'config', key, value);
  }
  symlinkSync(join(repoRoot, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, 'a.mjs'), 'x = 1;\n');
  git(dir, 'add', 'a.mjs');
  git(dir, 'commit', '-q', '-m', 'chore: start');
  return dir;
}

const status = (dir: string) => git(dir, 'status', '--short', '--untracked-files=no');
const committed = (dir: string, file = 'a.mjs') => git(dir, 'show', `HEAD:${file}`);

describe('the pre-commit hook', () => {
  it('formats a file that was staged with git add', () => {
    const dir = hookedRepo();
    writeFileSync(join(dir, 'a.mjs'), 'x  =   2\n');
    git(dir, 'add', 'a.mjs');
    git(dir, 'commit', '-q', '-m', 'chore: edit');
    expect(committed(dir)).toBe('x = 2;\n');
    expect(status(dir)).toBe('');
  });

  it('formats a file under commit -a', () => {
    const dir = hookedRepo();
    writeFileSync(join(dir, 'a.mjs'), 'x  =   2\n');
    git(dir, 'commit', '-q', '-a', '-m', 'chore: edit');
    expect(committed(dir)).toBe('x = 2;\n');
    expect(status(dir)).toBe('');
  });

  it('leaves index, commit and working tree in agreement after git commit <path>', () => {
    const dir = hookedRepo();
    writeFileSync(join(dir, 'a.mjs'), 'x  =   2\n');
    git(dir, 'commit', '-q', '-m', 'chore: edit', 'a.mjs');
    const first = committed(dir);
    expect(status(dir)).toBe('');
    expect(readFileSync(join(dir, 'a.mjs'), 'utf8')).toBe(first);
    git(dir, 'commit', '-q', '--allow-empty', '-m', 'chore: next');
    expect(committed(dir)).toBe(first);
  });
});
