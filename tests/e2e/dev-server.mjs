// `npm run test:dev` (second part): starts the real dev server on a copy of a small deck and checks what the
// companion server does: slide-ng-drag moves are written into the markdown (also for names and bare slide-ng-drag), drawings
// and {monaco-write} edits are saved to files, bad requests are refused, `--remote` needs its password, and a second dev
// server on the same deck stops before it touches anything.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { WebSocket } from 'ws';
import { launch, reporter } from './browser.mjs';
import { onInterrupt } from './cleanup.mjs';
import { restore } from './deck.mjs';
import { startDev, waitForDev } from './dev-run.mjs';

const WORK = 'tests/e2e/dev/work.md',
  SNIPPET = 'tests/e2e/dev/work-snippet.ts',
  DIR = 'tests/e2e/dev/.slide-ng'; // `.slide-ng` is next to the deck
const t = reporter();
const cleanup = () => {
  for (const f of [WORK, SNIPPET]) rmSync(f, { force: true });
  rmSync(DIR, { recursive: true, force: true });
};
onInterrupt(() => (cleanup(), restore()));
const fresh = () => {
  copyFileSync('tests/e2e/dev/slides.md', WORK);
  copyFileSync('tests/e2e/dev/snippet.ts', SNIPPET);
};
const read = () => readFileSync(WORK, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A saved note or a changed deck is rebuilt and the page reloads: `mark` sets a mark on the page before the change, and
// `untilReloaded` waits until the mark is gone, which is the reload itself and not a guess at how long the build takes.
const mark = (page) =>
  page.evaluate(() => {
    window.__rebuilt = true;
  });
const untilReloaded = (page) =>
  page.waitForFunction(() => window.__rebuilt === undefined, null, { timeout: 60000 });

const waitForFile = async (check, ms = 15000) => {
  for (let i = 0; i < ms / 250; i++) {
    if (check(read())) return true;
    await sleep(250);
  }
  return false;
};
async function dragBy(page, sel, dx, dy) {
  await page.bringToFront();
  await sleep(1500);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await sleep(1500);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await sleep(1500);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  const b = await page.locator(sel).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + dx / 2, b.y + b.height / 2 + dy / 2, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 3 });
  await page.mouse.up();
}
const open = async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await page.waitForTimeout(800);
  return page;
};
const api = (port, path, { method = 'GET', headers = {}, body } = {}) =>
  fetch(`http://localhost:${port}/__slide-ng${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
    redirect: 'manual',
  });

let browser, dev;
try {
  fresh();
  browser = await launch();

  // ===================================================================== local dev server
  const PORT = 4220,
    base = `http://localhost:${PORT}`;
  dev = await startDev({ port: PORT, deck: WORK });
  await waitForDev(dev);
  const page = await open(browser, `${base}/2`);
  await page.evaluate(() => {
    window.__marker = 'alive';
  });

  // ---- one deck runs one dev server: a second one stops before it touches anything
  const second = spawn(process.execPath, ['scripts/dev.mjs', '--port', '4229'], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, SLIDES_FILE: WORK },
  });
  let secondErr = '';
  second.stderr.on('data', (d) => (secondErr += d));
  const secondCode = await new Promise((done) => {
    const timer = setTimeout(() => (second.kill(), done('still running')), 30000);
    second.on('exit', (code) => (clearTimeout(timer), done(code)));
  });
  t.ok(
    'a second dev server on the same deck stops with a clear message',
    secondCode === 1 && /already runs for this deck/.test(secondErr),
    `${secondCode} ${secondErr.trim()}`,
  );
  t.ok('the first dev server still serves the deck', (await fetch(`${base}/2`)).ok);

  const session = await (await fetch(`${base}/__slide-ng/session`)).json();
  t.ok(
    'the dev server answers /__slide-ng through the proxy and gives a token',
    typeof session.token === 'string' && session.token.length >= 32,
  );

  // ---- slide-ng-drag write-back
  const before = read();
  await dragBy(page, '#b1', 60, 40);
  t.ok(
    'moving a slide-ng-drag writes its new place into slides.md',
    await waitForFile((s) => /id="b1" slide-ng-drag="\[(?!100,100,)\d+,\d+,160,60\]"/.test(s)),
    read()
      .split('\n')
      .find((l) => l.includes('b1')),
  );
  t.ok(
    'and changes nothing else in the file',
    read().replace(/slide-ng-drag="\[\d+,\d+,160,60\]"/, 'slide-ng-drag="[100,100,160,60]"') ===
      before,
  );

  await dragBy(page, '#b2', -50, 30);
  t.ok(
    'a named position is written to dragPos in the frontmatter',
    await waitForFile((s) => /dragPos:\n {2}named: (?!300,200,)\d+,\d+,100,100\n/.test(s)),
    read().slice(0, 140),
  );
  t.ok(
    'the slide-ng-drag="named" tag itself is kept',
    read().includes('id="b2" slide-ng-drag="named"'),
  );

  await dragBy(page, '#b3', 40, 20);
  t.ok(
    'a bare slide-ng-drag becomes slide-ng-drag="[x,y,w,NaN]"',
    await waitForFile((s) => /id="b3" slide-ng-drag="\[\d+,\d+,\d+,NaN\]"/.test(s)),
    read()
      .split('\n')
      .find((l) => l.includes('b3')),
  );

  const x0 = +/id="b1" slide-ng-drag="\[(\d+),/.exec(read())[1];
  await sleep(4000);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await page.keyboard.press('Escape');
  await dragBy(page, '#b1', 0, 0); // select without moving
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  t.ok(
    'arrow keys nudge and are saved once the keys rest',
    await waitForFile((s) => +/id="b1" slide-ng-drag="\[(\d+),/.exec(s)?.[1] === x0 + 3),
    `${x0} -> ${/id="b1" slide-ng-drag="\[(\d+),/.exec(read())?.[1]}`,
  );

  // after the page reloads or hot-updates, the element is where the file says
  await sleep(4000);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  const fileX = +/id="b1" slide-ng-drag="\[(\d+),/.exec(read())[1];
  t.ok(
    'after the rebuild the element is at the written place',
    (await page.locator('#b1').evaluate((e) => parseFloat(e.style.left))) === fileX,
    String(fileX),
  );

  // ---- drawings
  await page.locator('#nav-drawing').click({ force: true });
  await page.waitForTimeout(300);
  const c = await page.locator('#slide-content').boundingBox();
  await page.mouse.move(c.x + c.width * 0.2, c.y + c.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width * 0.4, c.y + c.height * 0.8, { steps: 6 });
  await page.mouse.up();
  let drawn = false;
  for (let i = 0; i < 40 && !drawn; i++) {
    await sleep(250);
    drawn = existsSync(`${DIR}/drawings/2.svg`);
  }
  t.ok(
    'a drawing is saved to .slide-ng/drawings/2.svg next to the deck (drawings.persist)',
    drawn && /<svg[^>]*>.*<path/s.test(readFileSync(`${DIR}/drawings/2.svg`, 'utf8')),
  );
  // Let the save settle first, so the clear is not swallowed by a save that is still running.
  await sleep(1000);
  await page.keyboard.press('c');
  let gone = false;
  for (let i = 0; i < 40 && !gone; i++) {
    await sleep(250);
    gone = !existsSync(`${DIR}/drawings/2.svg`);
  }
  t.ok('clearing the drawing deletes the file', gone);

  // ---- side editor
  await page.goto(`${base}/2`);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  const scriptsBefore = await page.evaluate(
    () => performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js')).length,
  );
  t.ok(
    'before the editor opens there is no coloured text and no highlighter',
    (await page.locator('#editor-highlight').count()) === 0,
  );
  await page.locator('#nav-editor').click({ force: true });
  await page.waitForFunction(
    () => document.querySelector('#editor-text')?.value.includes('# Two'),
    null,
    { timeout: 15000 },
  );
  // The text is coloured by Shiki, which is loaded when the editor opens (like Slidev's editor); the textarea is transparent on top of it.
  await page.waitForSelector('#editor-highlight pre.shiki', { timeout: 30000 });
  const colours = await page.evaluate(() => {
    const spans = [...document.querySelectorAll('#editor-highlight span span')];
    return {
      distinct: new Set(spans.map((s) => getComputedStyle(s).color)).size,
      text: getComputedStyle(document.querySelector('#editor-text')).color,
    };
  });
  t.ok(
    'the editor text is coloured with more than one colour',
    colours.distinct > 1,
    JSON.stringify(colours),
  );
  t.ok(
    'the textarea itself is transparent, so the colours show through',
    colours.text === 'rgba(0, 0, 0, 0)',
    colours.text,
  );
  const scriptsAfter = await page.evaluate(
    () => performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js')).length,
  );
  t.ok(
    'the highlighter came as extra files when the editor opened',
    scriptsAfter > scriptsBefore,
    `${scriptsBefore} -> ${scriptsAfter}`,
  );
  const metrics = await page.evaluate(() => {
    const props = [
      'fontFamily',
      'fontSize',
      'lineHeight',
      'letterSpacing',
      'whiteSpace',
      'overflowWrap',
      'wordBreak',
      'tabSize',
      'paddingLeft',
      'paddingTop',
    ];
    const read = (el) => {
      const s = getComputedStyle(el);
      return { ...Object.fromEntries(props.map((k) => [k, s[k]])), width: el.clientWidth };
    };
    return {
      colours: read(document.querySelector('#editor-highlight')),
      field: read(document.querySelector('#editor-text')),
      code: getComputedStyle(document.querySelector('#editor-highlight code')).lineHeight,
    };
  });
  t.ok(
    'the coloured copy and the textarea have the same font, spacing, wrapping and width',
    JSON.stringify(metrics.colours) === JSON.stringify(metrics.field) &&
      metrics.code === metrics.field.lineHeight,
    JSON.stringify(metrics),
  );
  t.ok(
    'the side editor shows the markdown of the slide, frontmatter included',
    (await page.locator('#editor-text').inputValue()).includes('dragPos:'),
  );
  const stageRight = await page.locator('.stage').evaluate((e) => getComputedStyle(e).right);
  t.ok('the slide makes room for it', stageRight === '420px', stageRight);
  await page.locator('#editor-text').click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await page.keyboard.type('\n\n<p id="from-editor">Typed in the editor</p>\n');
  t.ok(
    'what is typed is coloured too',
    await page
      .waitForFunction(
        () =>
          document.querySelector('#editor-highlight')?.textContent.includes('Typed in the editor'),
        null,
        { timeout: 5000 },
      )
      .then(
        () => true,
        () => false,
      ),
  );
  t.ok(
    'typing in the editor saves into the markdown file',
    await waitForFile((s) => s.includes('<p id="from-editor">Typed in the editor</p>')),
  );
  t.ok(
    'and the other slides of the file are untouched',
    read().includes('# One') && read().includes('# Three'),
  );
  await page.waitForSelector('#from-editor', { timeout: 30000 });
  t.ok(
    'the slide shows the new text after the rebuild',
    (await page.locator('#from-editor').innerText()) === 'Typed in the editor',
  );
  await page.waitForSelector('#editor-text');
  // A change made outside (another editor, git) shows up in the open editor while nothing is being typed.
  writeFileSync(WORK, read().replace('Typed in the editor', 'Changed outside'));
  await page
    .waitForFunction(
      () => document.querySelector('#editor-text')?.value.includes('Changed outside'),
      null,
      { timeout: 15000 },
    )
    .then(
      () => t.ok('the open side editor takes over a change made outside', true),
      () =>
        t.ok(
          'the open side editor takes over a change made outside',
          false,
          'the textarea kept the old text',
        ),
    );
  await page.locator('#editor-close').click();
  await page.waitForTimeout(300);
  t.ok(
    'the close button closes it and the slide gets its room back',
    (await page.locator('#side-editor').count()) === 0 &&
      (await page.locator('.stage').evaluate((e) => getComputedStyle(e).right)) === '0px',
  );

  // ---- presenter: edit the notes in place, and the side editor in the notes pane
  await page.goto(`${base}/presenter/1`);
  await page.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await page.waitForSelector('#notes-edit', { timeout: 15000 });
  await page.locator('#notes-edit').click();
  await page.waitForFunction(() => !document.querySelector('#note-editor')?.disabled, null, {
    timeout: 15000,
  });
  t.ok(
    'Edit Notes turns the notes into an empty text box for a slide without notes',
    (await page.locator('#note-editor').inputValue()) === '',
  );
  await page.locator('#note-editor').click();
  await mark(page);
  await page.keyboard.type('Edited in the presenter.\n[click] After the click.');
  t.ok(
    'typing a note saves it as the slide note in the markdown file',
    await waitForFile((s) =>
      s.includes('First slide.\n\n<!--\nEdited in the presenter.\n[click] After the click.\n-->'),
    ),
  );
  t.ok(
    'only the note is written: the slide and the other slides are untouched',
    read().includes('# One\n\nFirst slide.') &&
      read().includes('# Two') &&
      read().includes('# Three'),
  );
  // The note is part of the generated deck: the rebuild reloads the page, which opens the editor again; then leave editing.
  await untilReloaded(page);
  await page.waitForFunction(
    () => document.querySelector('#note-editor')?.value.includes('After the click.'),
    null,
    { timeout: 30000 },
  );
  await page.locator('#note-editor').press('Escape');
  await page.waitForSelector('.slidev-note-click-mark', { timeout: 30000 });
  t.ok(
    'Escape ends editing and gives the focus back to the Edit Notes button',
    await page.evaluate(() => document.activeElement?.id === 'notes-edit'),
    await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)),
  );
  t.ok(
    'after editing the notes show the new text with a working click marker',
    (await page.locator('.grid-section.note .slidev-note').innerText()).includes(
      'Edited in the presenter.',
    ) && (await page.locator('.slidev-note-click-mark').count()) === 1,
  );
  await page.locator('#nav-editor').click();
  await page.waitForFunction(
    () => document.querySelector('.grid-section.note #editor-text')?.value.includes('# One'),
    null,
    { timeout: 15000 },
  );
  t.ok('the presenter bar opens the side editor in the notes pane', true);
  const deckFlag = await page.evaluate(() => localStorage.getItem('slide-ng-editor-open'));
  t.ok(
    "opening it on the presenter page does not open the audience page's editor",
    deckFlag !== 'true',
    String(deckFlag),
  );
  await page.locator('#editor-close').click();
  await page.waitForTimeout(300);
  t.ok(
    'closing it brings the notes back',
    (await page.locator('#side-editor').count()) === 0 &&
      (await page.locator('.grid-section.note .slidev-note').count()) === 1,
  );

  // ---- {monaco-write}
  await page.locator('#nav-drawing').click({ force: true }); // toolbar off, so the drawing layer lets clicks through
  await page.goto(`${base}/3`);
  await page.waitForSelector('.monaco-editor', { timeout: 60000 });
  await page.locator('.monaco-editor').click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await page.keyboard.type('\nexport const edited = true;');
  let saved = false;
  for (let i = 0; i < 40 && !saved; i++) {
    await sleep(250);
    saved = readFileSync(SNIPPET, 'utf8').includes('edited = true');
  }
  t.ok('{monaco-write} saves the edit into the snippet file', saved, readFileSync(SNIPPET, 'utf8'));
  t.ok(
    'the warning about {monaco-write} is gone and the file list holds only the snippet',
    existsSync(`${DIR}/monaco-files.json`) &&
      Object.values(JSON.parse(readFileSync(`${DIR}/monaco-files.json`, 'utf8'))).join() ===
        'work-snippet.ts',
  );

  // ---- notes: /overview edits one note, /notes-edit all of them in one text
  await page.goto(`${base}/overview`);
  const firstNote = page.locator('.overview-row[data-no="1"] .overview-note');
  await firstNote.waitFor({ timeout: 60000 });
  await sleep(1000); // the page has asked the server for its token
  const beforeKeys = read();
  await firstNote.focus();
  await page.keyboard.press('Enter');
  await page.locator('.overview-note-edit').waitFor({ timeout: 10000 });
  t.ok(
    '/overview: the note and its text box are named, and the note says it can be edited',
    (await firstNote.getAttribute('role')) === 'group' &&
      (await firstNote.getAttribute('aria-label')) === 'Notes of slide 1' &&
      (
        await page.locator(`#${await firstNote.getAttribute('aria-describedby')}`).textContent()
      ).includes('Editable') &&
      (await page.locator('.overview-note-edit').getAttribute('aria-label')) === 'Notes of slide 1',
  );
  await page.keyboard.type('Not kept.');
  await page.keyboard.press('Escape');
  await sleep(500);
  t.ok(
    '/overview: Enter on a note edits it, Escape cancels and gives the focus back to the note',
    (await page.locator('.overview-note-edit').count()) === 0 &&
      (await firstNote.evaluate((e) => e === document.activeElement)) &&
      read() === beforeKeys,
  );
  await mark(page);
  await firstNote.dblclick();
  await page.locator('.overview-note-edit').waitFor({ timeout: 10000 });
  await page.locator('.overview-note-edit').fill('Said in the overview.');
  await page.locator('header h1').click(); // leaving the text saves it
  t.ok(
    'a note edited in /overview is saved into the markdown file',
    await waitForFile((s) =>
      /# One\n\nFirst slide\.\n\n<!--\nSaid in the overview\.\n-->\n/.test(s),
    ),
    read().slice(0, 200),
  );
  t.ok(
    '/overview: how the save ended is said in a live region',
    await page
      .waitForFunction(
        () =>
          document.querySelector('#overview-note-announce[role="status"]')?.textContent.trim() ===
          'Notes of slide 1: Saved.',
        null,
        { timeout: 3000 },
      )
      .then(
        () => true,
        () => false,
      ),
  );
  await untilReloaded(page); // the deck is rebuilt
  await page.goto(`${base}/notes-edit`);
  const area = page.locator('#notes-edit-text');
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-text')?.value.includes('Said in the overview.'),
    null,
    { timeout: 60000 },
  );
  const notesText = await area.inputValue();
  t.ok(
    '/notes-edit has a main landmark',
    (await page.locator('main #notes-edit-text').count()) === 1,
  );
  t.ok(
    '/notes-edit shows every note after its --- #N line',
    /^--- #1\n\nSaid in the overview\.\n\n--- #2\n[\s\S]*--- #3\n$/.test(notesText),
    notesText,
  );
  const beforeNotes = read();
  await mark(page);
  await area.fill(notesText.replace(/--- #3\n$/, '--- #3\n\nTyped for three.\n'));
  t.ok(
    'typing in /notes-edit saves the changed note into its slide',
    await waitForFile((s) => s.includes('<!--\nTyped for three.\n-->')),
  );
  t.ok(
    'and leaves the other slides as they were',
    read().trimEnd() === `${beforeNotes.trimEnd()}\n\n<!--\nTyped for three.\n-->`,
  );
  await untilReloaded(page);
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-status')?.dataset.status === 'saved',
    null,
    { timeout: 60000 },
  );
  const afterThree = read();
  await area.fill((await area.inputValue()).replace('--- #2', 'two'));
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-status')?.dataset.status === 'invalid',
    null,
    { timeout: 15000 },
  );
  t.ok(
    '/notes-edit refuses a text whose --- #N lines changed, and writes nothing',
    (await page.locator('#notes-edit-status').getAttribute('data-status')) === 'invalid' &&
      read() === afterThree,
  );
  // A --> in a note is written -- >, as the presenter's note editor does, instead of being refused.
  await page.evaluate(() => sessionStorage.clear()); // no draft of the broken text
  await page.goto(`${base}/notes-edit`);
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-status')?.dataset.status === 'saved',
    null,
    { timeout: 60000 },
  );
  await mark(page);
  await area.fill((await area.inputValue()).replace('Typed for three.', 'Arrow --> here.'));
  t.ok(
    '/notes-edit writes --> in a note as -- >',
    await waitForFile((s) => s.includes('<!--\nArrow -- > here.\n-->')),
    read().slice(-80),
  );
  await untilReloaded(page); // the deck is rebuilt
  // Keys typed while the page reads the notes again after a reload are kept (the notes answer late here).
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-status')?.dataset.status === 'saved',
    null,
    { timeout: 60000 },
  );
  await page.evaluate(() => {
    const shown = document.querySelector('#notes-edit-text').value;
    const text = shown.replace('here.', 'here. draft');
    const at = text.indexOf('draft') + 'draft'.length;
    // `saved` is the notes the page knew from the files: the text is a change of them.
    const saved = shown
      .split(/^--- #(\d+)[ \t]*$/m)
      .filter((_, i) => i > 0 && i % 2 === 0)
      .map((note) => note.trim());
    sessionStorage.setItem(
      'slide-ng-notes-draft',
      JSON.stringify({ text, start: at, end: at, at: Date.now(), saved }),
    );
  });
  await page.route('**/__slide-ng/notes', async (route) => {
    await sleep(2500);
    await route.continue().catch(() => {}); // unrouted meanwhile: Playwright has let it through
  });
  await page.reload();
  await page.locator('#notes-edit-text:not([disabled])').waitFor({ timeout: 60000 });
  const whileLoading = await page.locator('#notes-edit-status').getAttribute('data-status');
  await mark(page);
  await page.keyboard.type(' typed', { delay: 50 });
  t.ok(
    '/notes-edit keeps the keys typed while the notes load after a reload',
    whileLoading === 'loading' &&
      (await waitForFile((s) => s.includes('<!--\nArrow -- > here. draft typed\n-->'))),
    `${whileLoading} ${read().slice(-80)}`,
  );
  await page.unroute('**/__slide-ng/notes');
  await untilReloaded(page);
  // Keys typed before the app has started again (its script answers late here) are kept by index.html and typed in then.
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-status')?.dataset.status === 'saved',
    null,
    { timeout: 60000 },
  );
  await page.route('**/main.js', async (route) => {
    await sleep(2500);
    await route.continue().catch(() => {});
  });
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => typeof window.slideNgEarlyKeys === 'function', null, {
    timeout: 60000,
  });
  const early = await page.locator('#notes-edit-text').count();
  await mark(page);
  await page.keyboard.type(' early', { delay: 50 });
  t.ok(
    '/notes-edit keeps the keys typed before the app is back after a reload',
    early === 0 &&
      (await waitForFile((s) => s.includes('<!--\nArrow -- > here. draft typed early\n-->'))),
    `${early} ${read().slice(-80)}`,
  );
  await page.unroute('**/main.js');
  await untilReloaded(page);
  // Keys pressed on another page while the draft is still fresh are not typed into the notes when /notes-edit opens by a link.
  await page.goto(`${base}/entry`);
  await page.locator('a[href$="/notes-edit"]').waitFor({ timeout: 60000 });
  const keptOnEntry = await page.evaluate(() => typeof window.slideNgEarlyKeys);
  await page.keyboard.type('foreign', { delay: 30 });
  await page.locator('a[href$="/notes-edit"]').click();
  await page.waitForFunction(
    () => document.querySelector('#notes-edit-status')?.dataset.status === 'saved',
    null,
    { timeout: 60000 },
  );
  await sleep(2000);
  t.ok(
    '/notes-edit does not type in keys pressed on another page',
    keptOnEntry === 'undefined' &&
      !(await page.locator('#notes-edit-text').inputValue()).includes('foreign') &&
      !read().includes('foreign'),
    `${keptOnEntry} ${read().slice(-80)}`,
  );

  // ---- the error overlay: the same text live and after a reload (with the did-you-mean and the markdown line of the
  // error), and a generator error that comes after an Angular one replaces it
  {
    const good = read();
    const shown = (p) =>
      p
        .evaluate(() => {
          const r = document.querySelector('vite-error-overlay')?.shadowRoot;
          return r
            ? {
                message: r.querySelector('.message-body')?.textContent ?? '',
                file: r.querySelector('.file')?.textContent ?? '',
              }
            : null;
        })
        .catch(() => null);
    const waitShown = async (p, test) => {
      for (let i = 0; i < 120; i++) {
        const s = await shown(p);
        if (s && test(s)) return s;
        await sleep(500);
      }
      return shown(p);
    };
    const errPage = await open(browser, `${base}/2`);
    const withTag = good.replace('\n\n---\n\n# Three', '\n\n<slide-ng-tocc />\n\n---\n\n# Three');
    const tagLine = withTag.split('\n').indexOf('<slide-ng-tocc />') + 1;
    writeFileSync(WORK, withTag);
    const unknown = (s) => s.message.includes('(did you mean <slide-ng-toc>?)');
    const live = await waitShown(errPage, unknown);
    t.ok(
      'error overlay: an Angular error names the markdown line of the error, once, with the did-you-mean',
      live &&
        unknown(live) &&
        live.file.endsWith(`(slide 2, work.md:${tagLine})`) &&
        live.file.split('(slide').length === 2,
      JSON.stringify(live),
    );
    await errPage.reload();
    const reloaded = await waitShown(errPage, unknown);
    t.ok(
      'error overlay: after a reload it reads as it did live',
      JSON.stringify(reloaded) === JSON.stringify(live),
      `${JSON.stringify(reloaded)} vs ${JSON.stringify(live)}`,
    );
    writeFileSync(
      WORK,
      good.replace('\n\n---\n\n# Three', '\n\n<div class="mt-2">\n\nOpen\n\n---\n\n# Three'),
    );
    const unclosed = (s) => /slide 2: <div class="mt-2"> is never closed/.test(s.message);
    const generator = await waitShown(errPage, unclosed);
    t.ok(
      'error overlay: a generator error after an Angular one replaces it',
      generator && unclosed(generator) && !generator.message.includes('slide-ng-tocc'),
      JSON.stringify(generator),
    );
    await errPage.reload();
    const generatorReloaded = await waitShown(errPage, unclosed);
    t.ok(
      'error overlay: the generator error also shows after a reload',
      generatorReloaded && unclosed(generatorReloaded),
      JSON.stringify(generatorReloaded),
    );
    await mark(page);
    writeFileSync(WORK, good);
    await errPage.waitForFunction(() => !document.querySelector('vite-error-overlay'), null, {
      timeout: 60000,
    });
    await errPage.close();
    await untilReloaded(page);
  }

  // ---- bad requests, through the proxy
  const drag = (headers, extra = {}) =>
    api(PORT, '/slides/2/drag', {
      method: 'POST',
      headers,
      body: { site: 0, pos: '1,2,3,4' },
      ...extra,
    });
  const snapshot = read();
  t.ok('no token: refused', (await drag({})).status === 403);
  t.ok('wrong token: refused', (await drag({ 'x-slide-ng-token': 'nope' })).status === 403);
  t.ok(
    'right token but a foreign Origin: refused',
    (await drag({ 'x-slide-ng-token': session.token, origin: 'http://evil.example' })).status ===
      403,
  );
  t.ok(
    'a path in the address is not a route',
    (
      await api(PORT, '/monaco/..%2F..%2Fetc%2Fpasswd', {
        method: 'PUT',
        headers: { 'x-slide-ng-token': session.token },
        body: { content: 'x' },
      })
    ).status === 404,
  );
  t.ok('nothing was written by the refused requests', read() === snapshot);
  const ws = (query, headers = {}) =>
    new Promise((resolve) => {
      const s = new WebSocket(`ws://localhost:${PORT}/__slide-ng/ws${query}`, { headers });
      s.on('open', () => {
        s.close();
        resolve('open');
      });
      s.on('unexpected-response', (_q, res) => resolve(String(res.statusCode)));
      s.on('error', () => resolve('error'));
    });
  t.ok('WebSocket with a wrong token is refused', (await ws('?token=nope')) === '403');
  t.ok(
    'WebSocket with a foreign Origin is refused',
    (await ws(`?token=${session.token}`, { origin: 'http://evil.example' })) === '403',
  );
  t.ok('WebSocket with the token is accepted', (await ws(`?token=${session.token}`)) === 'open');

  // ---- MCP over HTTP at /__mcp, through the proxy
  // The page is still on slide 3 from the {monaco-write} check; open slide 1 so goto_slide really has to move it.
  await page.goto(`${base}/1`);
  await page.waitForFunction(() =>
    /^slide 1\//.test(document.querySelector('#hud')?.innerText ?? ''),
  );
  const mcp = await new Client({ name: 'dev-test', version: '1.0.0' });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(`${base}/__mcp`)));
  const mcpTools = (await mcp.listTools()).tools.map((x) => x.name);
  t.ok(
    'mcp: /__mcp answers through the proxy with the slide tools, get_info and goto_slide',
    ['list_slides', 'update_slide', 'get_info', 'goto_slide'].every((n) => mcpTools.includes(n)),
    mcpTools.join(),
  );
  const mcpJson = async (name, args = {}) =>
    JSON.parse((await mcp.callTool({ name, arguments: args })).content[0].text);
  const info = await mcpJson('get_info');
  t.ok(
    'mcp: get_info names the entry, the slide count and the address',
    info.entry.endsWith('work.md') && info.slides > 2 && info.url === `${base}/`,
    JSON.stringify(info),
  );
  await page.bringToFront();
  await mcpJson('goto_slide', { no: 3 });
  t.ok(
    'mcp: goto_slide moves the open window',
    await page
      .waitForFunction(
        () => /^slide 3\//.test(document.querySelector('#hud')?.innerText ?? ''),
        null,
        {
          timeout: 10000,
        },
      )
      .then(
        () => true,
        () => false,
      ),
    await page.locator('#hud').innerText(),
  );
  // Slide 3 has no clicks and the window is at its last step (0) already: the step asked for is not taken, and the answer says so.
  const clamped = await mcpJson('goto_slide', { no: 3, clicks: 50 });
  t.ok(
    'mcp: goto_slide past the last click answers the step the window took',
    clamped.clicks === 0 && (await mcpJson('get_info')).current?.clicks === 0,
    JSON.stringify(clamped),
  );
  await mcp.close();
  t.ok(
    'mcp: a foreign Origin is refused',
    (
      await fetch(`${base}/__mcp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          origin: 'http://evil.example',
        },
        body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}',
      })
    ).status === 403,
  );
  await page.close();
  await dev.stop();

  // ===================================================================== --remote with a password
  fresh();
  const RPORT = 4221,
    rbase = `http://127.0.0.1:${RPORT}`;
  dev = await startDev({ port: RPORT, deck: WORK, args: ['--remote=secret'] });
  await waitForDev(dev, rbase);
  t.ok('--remote: no password, no session', (await api(RPORT, '/session')).status === 401);
  const mcpPost = (headers) =>
    fetch(`${rbase}/__mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}',
    });
  t.ok(
    '--remote: /__mcp needs the password, given as a bearer token',
    (await mcpPost({})).status === 401 &&
      (await mcpPost({ authorization: 'Bearer secret' })).status === 200,
  );
  t.ok(
    '--remote: a wrong password is refused',
    (await api(RPORT, '/login', { method: 'POST', body: { password: 'wrong' } })).status === 401,
  );
  const login = await api(RPORT, '/login', { method: 'POST', body: { password: 'secret' } });
  const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
  t.ok(
    '--remote: the right password gives a cookie',
    login.status === 200 && cookie.startsWith('slide-ng-auth='),
  );
  const rsession = await (await api(RPORT, '/session', { headers: { cookie } })).json();
  t.ok('--remote: with the cookie the session gives its token', typeof rsession.token === 'string');
  const wsr = (headers) =>
    new Promise((resolve) => {
      const s = new WebSocket(`ws://127.0.0.1:${RPORT}/__slide-ng/ws?token=${rsession.token}`, {
        headers,
      });
      s.on('open', () => {
        s.close();
        resolve('open');
      });
      s.on('unexpected-response', (_q, res) => resolve(String(res.statusCode)));
      s.on('error', () => resolve('error'));
    });
  t.ok('--remote: WebSocket without the cookie is refused', (await wsr({})) === '401');
  t.ok('--remote: WebSocket with the cookie is accepted', (await wsr({ cookie })) === 'open');
  t.ok(
    '--remote: a write with the token but no cookie is refused',
    (
      await api(RPORT, '/slides/2/drag', {
        method: 'POST',
        headers: { 'x-slide-ng-token': rsession.token },
        body: { site: 0, pos: '1,2,3,4' },
      })
    ).status === 401,
  );

  // two separate browsers (own storage, no shared BroadcastChannel): the presenter drives, the viewer follows over the WebSocket
  const a = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const b = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const presenter = await a.newPage(),
    viewer = await b.newPage();
  await presenter.goto(`${rbase}/presenter/1?password=secret`);
  // The viewer opens the root: the router's redirect to /1 drops the query, the password must be read before it.
  await viewer.goto(`${rbase}/?password=secret`);
  for (const p of [presenter, viewer])
    await p.waitForFunction(
      () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
      null,
      { timeout: 60000 },
    );
  // The login runs while the deck opens; on a slow machine the address is cleaned a moment after the HUD shows.
  for (const p of [presenter, viewer])
    await p
      .waitForFunction(() => !location.search.includes('password'), null, { timeout: 15000 })
      .catch(() => {});
  t.ok(
    '--remote: the password is removed from the address bar',
    !presenter.url().includes('password') && !viewer.url().includes('password'),
    presenter.url(),
  );
  await presenter.waitForTimeout(1500);
  await presenter.bringToFront();
  await presenter.keyboard.press('ArrowDown');
  let followed = false;
  for (let i = 0; i < 30 && !followed; i++) {
    await sleep(250);
    followed = /slide 2\//.test(await viewer.locator('#hud').innerText());
  }
  t.ok(
    '--remote: the viewer in another browser follows the presenter over the WebSocket',
    followed,
    await viewer.locator('#hud').innerText(),
  );
  // Without the password (the prompt is dismissed) the presenter page sends you to the slides, as in Slidev.
  const outsider = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const stranger = await outsider.newPage();
  stranger.on('dialog', (d) => d.dismiss());
  await stranger.goto(`${rbase}/presenter/1`);
  await stranger
    .waitForFunction(() => !location.pathname.startsWith('/presenter'), null, { timeout: 30000 })
    .catch(() => {});
  t.ok(
    '--remote: without the password /presenter goes to the slides (no notes)',
    !new URL(stranger.url()).pathname.startsWith('/presenter'),
    stranger.url(),
  );
  await outsider.close();
  await a.close();
  await b.close();
  // A viewer on another machine (127.0.0.2 is not a local host name to the app) only follows; goto_slide still learns the
  // step it took. Slide 2 has no clicks: once after a move to it, once while the window is there already.
  const far = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const farViewer = await far.newPage();
  await farViewer.goto(`http://127.0.0.2:${RPORT}/3?password=secret`);
  await farViewer.waitForFunction(
    () => /^slide 3\/[\s\S]*clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await farViewer.waitForTimeout(1500);
  const rmcp = new Client({ name: 'dev-test', version: '1.0.0' });
  await rmcp.connect(
    new StreamableHTTPClientTransport(new URL(`${rbase}/__mcp`), {
      requestInit: { headers: { authorization: 'Bearer secret' } },
    }),
  );
  const rgoto = async (args) =>
    JSON.parse((await rmcp.callTool({ name: 'goto_slide', arguments: args })).content[0].text);
  // A slow window (10x CPU slowdown, so its report comes late): goto_slide waits for the report. It used to wait a fixed
  // half second and then answer the asked step, so this check failed now and then on a busy machine.
  const cdp = await far.newCDPSession(farViewer);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 10 });
  const moved = await rgoto({ no: 2, clicks: 50 });
  const stayed = await rgoto({ no: 2, clicks: 50 });
  t.ok(
    '--remote: goto_slide past the last click answers the step a viewer on another machine took',
    moved.windows === 1 && moved.clicks === 0 && stayed.clicks === 0,
    JSON.stringify([moved, stayed]),
  );
  await rmcp.close();
  await far.close();
  await dev.stop();

  // ===================================================================== --remote without a password: a random one is made
  // (on a deck with `routerMode: hash`, whose addresses have the route and the password after `#/`)
  fresh();
  writeFileSync(
    WORK,
    read().replace('title: Dev write test', 'title: Dev write test\nrouterMode: hash'),
  );
  const OPORT = 4232,
    obase = `http://127.0.0.1:${OPORT}`;
  dev = await startDev({ port: OPORT, deck: WORK, args: ['--remote'] });
  await waitForDev(dev, obase);
  for (let i = 0; i < 40 && !/random one was made/.test(dev.output()); i++) await sleep(250);
  // The proxy answers before the companion server is up; wait until /session is answered by the companion itself.
  for (let i = 0; i < 80; i++) {
    const status = await api(OPORT, '/session').then(
      (r) => r.status,
      () => 0,
    );
    if (status === 401) break;
    await sleep(250);
  }
  const made = /random one was made for this run: (\S+)/.exec(dev.output())?.[1] ?? '';
  t.ok(
    '--remote without a password: a random password of 16+ characters is printed',
    made.length >= 16,
    made,
  );
  t.ok(
    '--remote without a password: the presenter address carries it, after #/ for a hash deck',
    dev.output().includes(`/#/presenter/1?password=${encodeURIComponent(made)}`) &&
      dev.output().includes(`:${OPORT}/#/?password=${encodeURIComponent(made)}`),
  );
  // The printed hash address logs in: no password prompt, the WebSocket of the deck is accepted, the password leaves the address.
  const hashContext = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const hashPage = await hashContext.newPage();
  const prompts = [];
  hashPage.on('dialog', (d) => (prompts.push(d.message()), d.dismiss()));
  await hashPage.goto(`${obase}/#/?password=${encodeURIComponent(made)}`);
  await hashPage.waitForFunction(
    () => /clicks \d+\/\d+/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await hashPage
    .waitForFunction(() => !location.href.includes('password'), null, { timeout: 15000 })
    .catch(() => {});
  t.ok(
    '--remote with routerMode hash: the printed /#/?password= address logs in without a prompt',
    prompts.length === 0 &&
      !hashPage.url().includes('password') &&
      new URL(hashPage.url()).hash.startsWith('#/') &&
      (await hashContext.cookies()).length > 0,
    `${hashPage.url()} ${prompts.join()}`,
  );
  await hashContext.close();
  t.ok(
    '--remote without a password: there is no passwordless mode, the session needs the login',
    (await api(OPORT, '/session')).status === 401,
  );
  t.ok(
    '--remote without a password: an empty password is refused',
    (await api(OPORT, '/login', { method: 'POST', body: { password: '' } })).status === 401,
  );
  const ologin = await api(OPORT, '/login', { method: 'POST', body: { password: made } });
  const ocookie = ologin.headers.get('set-cookie')?.split(';')[0] ?? '';
  t.ok(
    '--remote without a password: the printed password logs in',
    ologin.status === 200 && ocookie !== '',
  );
  const osession = await api(OPORT, '/session', { headers: { cookie: ocookie } });
  t.ok(
    '--remote without a password: after the login the session gives its token',
    osession.status === 200 && typeof (await osession.json()).token === 'string',
  );
  t.ok(
    '--remote without a password: a foreign Origin is refused',
    (await api(OPORT, '/session', { headers: { cookie: ocookie, origin: 'http://evil.example' } }))
      .status === 403,
  );
  // Wrong passwords are limited per client address through the real proxy; what the client writes in X-Forwarded-For does not help.
  const forged = (n) => ({ 'x-forwarded-for': `10.9.8.${n}` });
  const statuses = [];
  for (let i = 0; i < 6; i++)
    statuses.push(
      (
        await api(OPORT, '/login', {
          method: 'POST',
          body: { password: `x${i}` },
          headers: forged(i),
        })
      ).status,
    );
  t.ok(
    '--remote: after 5 wrong passwords the client is locked out, however it fills X-Forwarded-For',
    statuses.indexOf(429) === 5 &&
      statuses.slice(0, 5).every((s) => s === 401) &&
      statuses.slice(5).every((s) => s === 429),
    statuses.join(),
  );
  const locked = await api(OPORT, '/login', { method: 'POST', body: { password: made } });
  t.ok('--remote: the lock also stops the right password', locked.status === 429);

  // ===================================================================== a first build that fails
  // The port shows the error page until the build works. Angular checks its port before it builds anything: that check
  // must not make the page step aside, or the browser gets "connection refused" (and a second dev server the port).
  await dev.stop();
  fresh();
  writeFileSync(WORK, read() + '\n\n<foo-barr></foo-barr>\n');
  const FPORT = 4233;
  dev = await startDev({ port: FPORT, deck: WORK });
  const waitingPage = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${FPORT}/`);
      return res.headers.has('x-slide-ng-waiting')
        ? `${res.status} ${await res.text()}`
        : `${res.status}`;
    } catch {
      return 'refused';
    }
  };
  let errorPage = '';
  for (let i = 0; i < 180 && !/foo-barr/.test(errorPage); i++) {
    await sleep(1000);
    errorPage = await waitingPage();
  }
  t.ok(
    'a first build that fails: the port shows the error page',
    errorPage.startsWith('503 ') &&
      errorPage.includes('The slides do not build yet') &&
      errorPage.includes('foo-barr'),
    errorPage.slice(0, 120),
  );
  await sleep(3000);
  const later = await waitingPage();
  t.ok('the error page stays on the port', later.startsWith('503 '), later.slice(0, 40));
} finally {
  await browser?.close();
  await dev?.stop();
  cleanup();
  restore();
}
process.exit(t.done());
