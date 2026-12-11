// Builds test decks with the real generator and Angular, and puts the generated files of the normal deck back at the end,
// also when a build fails or the run is interrupted.
import { execFileSync, spawn } from 'node:child_process';
import { onInterrupt } from './cleanup.mjs';

const ngBuild = (out) => [
  'node_modules/@angular/cli/bin/ng.js',
  'build',
  '--output-path',
  `dist/${out}`,
];
export const restore = () =>
  execFileSync(process.execPath, ['scripts/generate.mjs'], { stdio: 'ignore' });

/** Builds each `[out, slidesFile]` into dist/<out>; `SKIP_BUILD` skips it all. */
export async function buildDecks(decks) {
  if (process.env.SKIP_BUILD) return;
  let child = null;
  const run = (args, slides) =>
    new Promise((resolve, reject) => {
      child = spawn(process.execPath, args, {
        stdio: 'inherit',
        env: { ...process.env, SLIDES_FILE: slides },
      });
      child.once('error', reject);
      child.once('exit', (code, signal) =>
        code === 0
          ? resolve()
          : reject(new Error(`${args.join(' ')} ended with ${signal ?? code}`)),
      );
    });
  const forget = onInterrupt(() => {
    child?.kill('SIGTERM');
    restore();
  });
  try {
    for (const [out, slides] of decks) {
      await run(['scripts/generate.mjs'], slides);
      await run(ngBuild(out), slides);
    }
  } finally {
    forget();
    restore();
  }
}
