// `npm run test:dev`: runs the generator in watch mode on a small deck and checks that it keeps seeing changes
// after an editor's atomic save (a new file renamed over the old one), after a `src:` folder is deleted and made again, and
// that a missing `src:` file is named in the dev server's banner (src/slides/generated/problem.ts). The deck's config file
// (slide-ng.config.yaml) is watched too, also before it exists. The deck's own uno.config.mjs and theme.json are watched, a file
// that a failed run read is watched, a file saved while the run that read it still goes is picked up, a deck that shrinks while
// it fails keeps an index.ts that imports slides that are there, and a source path with spaces is named whole.
import { spawn, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reporter } from './browser.mjs';

const t = reporter();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const deck = mkdtempSync(join(tmpdir(), 'slide-ng-watch-'));
const card = join(deck, 'components/watch-card.ts');
const part = join(deck, 'pages/sub/part.md');
const cardText = (word) =>
  `import { Component } from '@angular/core';\n\n@Component({ selector: 'watch-card', template: '<b class="${word}">card</b>' })\nexport class WatchCard {}\n`;
mkdirSync(join(deck, 'components'));
mkdirSync(join(deck, 'pages/sub'), { recursive: true });
writeFileSync(
  join(deck, 'slides.md'),
  '# One\n\n<watch-card />\n\n<p class="my-shortcut">shortcut</p>\n\n---\nsrc: ./pages/sub/part.md\n---\n',
);
const base = readFileSync(join(deck, 'slides.md'), 'utf8');
writeFileSync(card, cardText('text-red-500'));
writeFileSync(part, '# Part\n');
const atomicSave = (file, text) => {
  writeFileSync(`${file}.swp`, text);
  renameSync(`${file}.swp`, file);
};
const problem = () => readFileSync('src/slides/generated/problem.ts', 'utf8');
const index = () => readFileSync('src/slides/generated/index.ts', 'utf8');
const config = join(deck, 'slide-ng.config.yaml');
// Waits until `check()` holds.
async function until(check) {
  for (let i = 0; i < 300; i++) {
    if (check()) return true;
    await sleep(100);
  }
  return false;
}
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const css = () => read('src/slides/generated/uno.css');

const gen = spawn(process.execPath, ['scripts/generate.mjs', '--watch'], {
  env: { ...process.env, SLIDES_FILE: join(deck, 'slides.md') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let runs = 0;
let output = '';
const lines = (d) => {
  output += d;
  runs = (output.match(/\[slides\] generated \d+ slides?/g) ?? []).length;
};
gen.stdout.on('data', lines);
gen.stderr.on('data', lines);
// Waits for one more run of the generator than `before`.
async function regenerated(before) {
  for (let i = 0; i < 300; i++) {
    if (runs > before) {
      await sleep(300); // the files are written; let the watches settle
      return true;
    }
    await sleep(100);
  }
  return false;
}
const step = async (name, change) => {
  const before = runs;
  change();
  t.ok(name, await regenerated(before), `${runs - before} runs`);
};

try {
  for (let i = 0; i < 300 && !output.includes('[slides] watching'); i++) await sleep(100);
  t.ok('the generator watches the deck', output.includes('[slides] watching'));
  await step('an atomic save of a component regenerates', () =>
    atomicSave(card, cardText('text-blue-500')),
  );
  await step('a later plain save of that component regenerates too', () =>
    appendFileSync(card, '// edited\n'),
  );
  await step('a second atomic save regenerates', () =>
    atomicSave(card, cardText('text-green-500')),
  );
  await step('a missing src: file regenerates', () =>
    rmSync(join(deck, 'pages'), { recursive: true }),
  );
  t.ok(
    'the banner names the missing src: file',
    /not found.*part\.md/.test(problem()) && problem().includes('LAST_GOOD = false'),
    problem(),
  );
  await step('the src: folder made again regenerates', () => {
    mkdirSync(join(deck, 'pages/sub'), { recursive: true });
    writeFileSync(part, '# Part again\n');
  });
  t.ok('the banner is cleared', problem().startsWith(`export const PROBLEM = "";`), problem());
  await step('an edit in the folder made again regenerates', () =>
    writeFileSync(part, '# Part edited\n'),
  );
  await step('a new config file regenerates', () =>
    writeFileSync(config, 'title: From the config file\n'),
  );
  t.ok('the config file sets the headmatter', index().includes('From the config file'));
  await step('an atomic save of the config file regenerates', () =>
    atomicSave(config, 'title: Edited config\n'),
  );
  t.ok('the edited config file is read', index().includes('Edited config'));
  writeFileSync(config, 'title: [unclosed\n');
  let broken = false;
  for (let i = 0; i < 300 && !broken; i++) {
    broken = problem().includes('slide-ng.config.yaml:1: the config file is not valid YAML');
    if (!broken) await sleep(100);
  }
  t.ok('a broken config file is named in the banner', broken, problem());
  await step('the config file fixed regenerates', () =>
    writeFileSync(config, 'title: Fixed config\n'),
  );
  t.ok('the fixed config file is read', index().includes('Fixed config'));

  const unoConfig = join(deck, 'uno.config.mjs');
  const shortcut = (color) =>
    `export default { shortcuts: { 'my-shortcut': '${color} font-bold' } };\n`;
  await step('a new uno.config.mjs of the deck regenerates', () =>
    writeFileSync(unoConfig, shortcut('text-red-500')),
  );
  t.ok('its shortcut is in the stylesheet', /\.my-shortcut\s*\{[^}]*font-weight/.test(css()));
  await step('an edited uno.config.mjs of the deck regenerates', () =>
    writeFileSync(unoConfig, shortcut('italic')),
  );
  t.ok('the edited shortcut is used', /\.my-shortcut\s*\{[^}]*font-style:\s*italic/.test(css()));
  await step('a theme.json of the deck regenerates', () =>
    writeFileSync(join(deck, 'theme.json'), '{ "name": "mine" }\n'),
  );

  // A deck that shrinks and breaks in one save: index.ts must not name slide files that were removed.
  const importsExist = () =>
    [...index().matchAll(/from '\.\/(slide-[\w.-]+)'/g)].every((m) =>
      existsSync(join('src/slides/generated', `${m[1]}.ts`)),
    );
  writeFileSync(join(deck, 'slides.md'), '# One\n\n<v-click>x</v-click>\n');
  t.ok(
    'a failing run is shown in the banner',
    await until(
      () => problem().includes('LAST_GOOD = true') && !problem().includes('PROBLEM = ""'),
    ),
    problem(),
  );
  t.ok('index.ts imports only slide files that are there', importsExist(), index().slice(0, 400));

  // A file that a failed run read is watched: fixing it ends the failure. Its path has spaces.
  const spaced = join(deck, 'my pages/part two.md');
  mkdirSync(join(deck, 'my pages'));
  writeFileSync(spaced, '# Two\n\n<v-click>x</v-click>\n');
  writeFileSync(join(deck, 'slides.md'), `${base}\n---\nsrc: ./my pages/part two.md\n---\n`);
  t.ok(
    'a failed run names the imported file',
    await until(() => problem().includes('LAST_GOOD = true') && problem().includes('slide 3')),
    problem(),
  );
  writeFileSync(spaced, '# Two fixed\n');
  t.ok(
    'fixing the file the failed run read clears the banner',
    await until(() => problem().startsWith('export const PROBLEM = "";')),
    problem(),
  );
  const sourcePaths = read('src/slides/generated/source-paths.ts');
  t.ok(
    'a source path with spaces is named whole',
    sourcePaths.includes('my pages/part two.md') && !sourcePaths.includes('"my"'),
    sourcePaths,
  );
} finally {
  if (t.fail) console.log(output.slice(-2000));
  gen.kill();
  rmSync(deck, { recursive: true, force: true });
  execFileSync(process.execPath, ['scripts/generate.mjs'], { stdio: 'ignore' }); // the normal deck's files back
}

// A file saved while the run that read it still goes: a `pre` transformer holds the run until a gate file is there.
const slow = mkdtempSync(join(tmpdir(), 'slide-ng-watch-'));
const gate = join(slow, 'go');
const started = join(slow, 'started');
mkdirSync(join(slow, 'setup'));
mkdirSync(join(slow, 'pages'));
writeFileSync(
  join(slow, 'setup/transformers.ts'),
  `import { existsSync, writeFileSync } from 'node:fs';
export default () => ({
  pre: [
    async () => {
      writeFileSync(${JSON.stringify(started)}, 'x');
      for (let i = 0; i < 200 && !existsSync(${JSON.stringify(gate)}); i++)
        await new Promise((r) => setTimeout(r, 100));
    },
  ],
});
`,
);
writeFileSync(join(slow, 'slides.md'), '# One\n');
writeFileSync(join(slow, 'pages/part.md'), '# PART VERSION ONE\n');
writeFileSync(gate, 'x');
const slowGen = spawn(process.execPath, ['scripts/generate.mjs', '--watch'], {
  env: { ...process.env, SLIDES_FILE: join(slow, 'slides.md') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let slowOutput = '';
for (const stream of [slowGen.stdout, slowGen.stderr]) stream.on('data', (d) => (slowOutput += d));
try {
  t.ok(
    'the generator of the slow deck watches',
    await until(() => slowOutput.includes('[slides] watching')),
  );
  rmSync(gate);
  rmSync(started);
  writeFileSync(join(slow, 'slides.md'), '# One\n\n---\nsrc: ./pages/part.md\n---\n');
  t.ok('the run that reads the new file is under way', await until(() => existsSync(started)));
  writeFileSync(join(slow, 'pages/part.md'), '# PART VERSION TWO\n');
  writeFileSync(gate, 'x');
  t.ok(
    'a file saved while the run that read it goes is picked up',
    await until(() => read('src/slides/generated/slide-002.ts').includes('PART VERSION TWO')),
    read('src/slides/generated/slide-002.ts').slice(0, 300),
  );
} finally {
  if (t.fail) console.log(slowOutput.slice(-2000));
  slowGen.kill();
  rmSync(slow, { recursive: true, force: true });
  execFileSync(process.execPath, ['scripts/generate.mjs'], { stdio: 'ignore' });
}
process.exit(t.done());
