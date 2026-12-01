// `npm run test:dev`: starts the dev server, edits slides.md five times and checks that
// the open page updates each time WITHOUT a full reload (a marker set on `window` must survive).
// Note: we edit body text. Changing a slide's title or frontmatter also changes the generated
// index.ts, and the dev server does a full reload for that (see docs/STATUS.md).
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, reporter } from './browser.mjs';
import { onInterrupt } from './cleanup.mjs';
import { restore } from './deck.mjs';
import { startDev, waitForDev } from './dev-run.mjs';

const FILE = 'slides.md',
  PORT = 4210,
  URL_ = `http://localhost:${PORT}`;
const original = readFileSync(FILE, 'utf8');
const t = reporter();
onInterrupt(() => writeFileSync(FILE, original));

let browser, dev;
try {
  dev = await startDev({ port: PORT, deck: FILE });
  await waitForDev(dev);
  browser = await launch();
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto(`${URL_}/2`);
  await page.waitForFunction(
    () => /slide 2/.test(document.querySelector('#hud')?.innerText ?? ''),
    null,
    { timeout: 60000 },
  );
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window['__marker'] = 'alive';
  });
  await page.locator('#ctr').click(); // counter is now 6; just reported below

  for (let n = 1; n <= 5; n++) {
    const started = Date.now();
    writeFileSync(
      FILE,
      original.replace('Count is {{ c.n() }}.', `Count is {{ c.n() }}. Edit ${n}.`),
    );
    let updated = true;
    try {
      await page.waitForFunction(
        (n) => document.querySelector('p')?.innerText.endsWith(`Edit ${n}.`),
        n,
        { timeout: 15000 },
      );
    } catch {
      updated = false;
    }
    await page.waitForTimeout(500);
    const marker = await page.evaluate(() => window['__marker']);
    const counter = await page
      .locator('#ctr')
      .innerText()
      .catch(() => '?');
    t.ok(
      `edit ${n}: page updated without reload`,
      updated && marker === 'alive',
      `${Date.now() - started}ms, marker=${marker}, ${counter}`,
    );
  }
  t.ok('no console errors in the browser', problems.length === 0, JSON.stringify(problems));
} finally {
  writeFileSync(FILE, original);
  await browser?.close();
  await dev?.stop();
  restore(); // the watcher of the dev server did not get to regenerate the deck as it was
}
process.exit(t.done());
