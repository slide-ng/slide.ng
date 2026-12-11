// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = resolve(__dirname, 'resign-history.sh');
const baseEnv: Record<string, string | undefined> = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
};
delete baseEnv['GIT_DIR'];
delete baseEnv['GIT_INDEX_FILE'];

// A gpg that signs and verifies anything; it fails from the nth signature on when FAKE_GPG_FAIL_AFTER is set.
const FAKE_GPG = `#!/bin/sh
for a in "$@"; do
  if [ "$a" = --verify ]; then
    cat >/dev/null
    echo '[GNUPG:] GOODSIG ABCD fake'
    echo '[GNUPG:] VALIDSIG ABCD 2020-01-01 1 0 4 0 1 8 00 ABCD'
    echo '[GNUPG:] TRUST_ULTIMATE'
    exit 0
  fi
done
cat >/dev/null
if [ -n "\${FAKE_GPG_FAIL_AFTER:-}" ]; then
  n=$(cat "$FAKE_GPG_COUNT" 2>/dev/null || echo 0)
  echo $((n + 1)) >"$FAKE_GPG_COUNT"
  [ "$n" -lt "$FAKE_GPG_FAIL_AFTER" ] || { echo 'gpg: signing failed' >&2; exit 2; }
fi
echo '[GNUPG:] SIG_CREATED D 1 8 00 1 ABCD' >&2
printf -- '-----BEGIN PGP SIGNATURE-----\\n\\nZmFrZQ==\\n-----END PGP SIGNATURE-----\\n'
`;

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'resign-'));
  const gpg = join(dir, '..', `fakegpg-${Date.now()}-${Math.random().toString(36).slice(2)}.sh`);
  writeFileSync(gpg, FAKE_GPG);
  chmodSync(gpg, 0o755);
  const count = `${gpg}.count`;
  let tick = 1_700_000_000;
  const run = (args: string[], extra: Record<string, string> = {}) => {
    const env = { ...baseEnv, FAKE_GPG_COUNT: count, ...extra };
    const result = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  };
  const commit = (name: string) => {
    writeFileSync(join(dir, name), `${name}\n`);
    run(['add', name]);
    tick += 60;
    const when = `${tick} +0000`;
    run(['commit', '-q', '-m', `chore: add ${name}`], {
      GIT_AUTHOR_DATE: when,
      GIT_COMMITTER_DATE: when,
    });
    return run(['rev-parse', 'HEAD']);
  };
  run(['init', '-q', '-b', 'main']);
  for (const [key, value] of [
    ['user.name', 'Test'],
    ['user.email', 'test@example.com'],
    ['commit.gpgsign', 'false'],
  ]) {
    run(['config', key, value]);
  }
  const sign = () => {
    for (const [key, value] of [
      ['gpg.format', 'openpgp'],
      ['gpg.program', gpg],
      ['user.signingkey', 'ABCD'],
      ['commit.gpgsign', 'true'],
    ]) {
      run(['config', key, value]);
    }
  };
  const resign = (extra: Record<string, string> = {}) =>
    spawnSync('sh', [script], {
      cwd: dir,
      env: { ...baseEnv, FAKE_GPG_COUNT: count, ...extra },
      encoding: 'utf8',
    });
  return { dir, run, commit, sign, resign };
}

// main: a, b, then a merged side branch, then c.
function history() {
  const r = repo();
  r.commit('a');
  const b = r.commit('b');
  r.run(['checkout', '-q', '-b', 'side']);
  r.commit('s');
  r.run(['checkout', '-q', 'main']);
  r.commit('m');
  r.run(['merge', '--no-ff', '-q', '-m', 'chore: merge side', 'side']);
  const merge = r.run(['rev-parse', 'HEAD']);
  r.commit('c');
  return { ...r, b, merge };
}

describe('resign-history.sh', () => {
  it('signs every commit and moves the lightweight tags to the signed commits', () => {
    const h = history();
    h.run(['tag', 'v1', h.b]);
    h.run(['tag', 'v2', h.merge]);
    h.sign();
    const done = h.resign();
    expect(done.status, done.stderr).toBe(0);

    const tagged = (tag: string) => h.run(['rev-parse', `${tag}^{commit}`]);
    expect(tagged('v1')).not.toBe(h.b);
    expect(tagged('v2')).not.toBe(h.merge);
    expect(h.run(['log', '-1', '--format=%s', 'v1'])).toBe('chore: add b');
    expect(h.run(['log', '-1', '--format=%s', 'v2'])).toBe('chore: merge side');
    expect(h.run(['cat-file', '-p', 'v1'])).toContain('gpgsig');
    expect(h.run(['describe', '--tags', 'HEAD~1'])).toMatch(/^v2/);
    expect(h.run(['merge-base', '--is-ancestor', 'v1', 'HEAD'])).toBe('');
    expect(done.stdout).toContain('v1');
  });

  it('names a tag it cannot move and leaves it alone', () => {
    const h = history();
    h.run(['tag', '-a', 'v1', '-m', 'release', h.b]);
    h.sign();
    const done = h.resign();
    expect(done.status, done.stderr).toBe(0);
    expect(h.run(['rev-parse', 'v1^{commit}'])).toBe(h.b);
    expect(done.stdout + done.stderr).toMatch(/Tag v1 was not moved/);
  });

  it('tells what to do when the rebase stops because signing failed', () => {
    const h = history();
    h.sign();
    const failed = h.resign({ FAKE_GPG_FAIL_AFTER: '2' });
    expect(failed.status).not.toBe(0);
    expect(failed.stderr).toContain('git rebase --abort');
    const again = h.resign();
    expect(again.status).not.toBe(0);
    expect(again.stderr).toContain('git rebase --abort');
    expect(existsSync(join(h.dir, '.git', 'rebase-merge'))).toBe(true);
  });
});
