// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const VIEW =
  'view --userconfig /dev/null --registry https://registry.npmjs.org @scope/pkg@1.2.3 version';
const script = resolve(__dirname, '../.github/scripts/publish-once.sh');

// Runs the script in a folder with a stub npm that logs its arguments; `view` is npm view's exit code.
function release(event: string, view: number) {
  const dir = mkdtempSync(join(tmpdir(), 'release-'));
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'package.json'), '{"name":"@scope/pkg","version":"1.2.3"}');
  writeFileSync(
    join(dir, 'bin', 'npm'),
    `#!/bin/sh\necho "$@" >>"${dir}/npm.log"\n[ "$1" != view ] || exit ${view}\n`,
  );
  chmodSync(join(dir, 'bin', 'npm'), 0o755);
  const result = spawnSync('sh', [script], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_EVENT_NAME: event,
      PATH: `${join(dir, 'bin')}${delimiter}${process.env['PATH']}`,
    },
  });
  let log = '';
  try {
    log = readFileSync(join(dir, 'npm.log'), 'utf8');
  } catch {
    // The stub was never called.
  }
  return { ...result, log: log.trim().split('\n') };
}

describe('publish-once.sh', () => {
  it('publishes a version that npm does not have yet', () => {
    const run = release('workflow_dispatch', 1);
    expect(run.status, run.stderr).toBe(0);
    expect(run.log).toEqual([VIEW, 'publish --provenance --access public']);
  });

  it('does not publish again when a run by hand finds the version on npm', () => {
    const run = release('workflow_dispatch', 0);
    expect(run.status, run.stderr).toBe(0);
    expect(run.log).toEqual([VIEW]);
    expect(run.stdout).toContain('already on npm');
  });

  it('leaves a tag push alone: it publishes without asking npm first', () => {
    const run = release('push', 0);
    expect(run.log).toEqual(['publish --provenance --access public']);
  });
});
