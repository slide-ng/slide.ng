// `npm run test:e2e` (sixth part): builds tests/e2e/phase5/slides.md, a deck with a setup/ folder (docs/SETUP.md),
// and checks in a real browser that every setup hook changed the output and that `themeConfig` reaches the CSS and the slides.
// `node tests/e2e/phase5.mjs setup` runs one topic.
import { launch, reporter, serve } from './browser.mjs';
import { buildDecks } from './deck.mjs';
import { makeContext, topicsToRun } from './helpers.mjs';

const topics = topicsToRun(['setup', 'theme-config', 'transitions', 'hooks', 'globals']);
await buildDecks([['phase5', 'tests/e2e/phase5/slides.md']]);
const { server, port } = await serve('dist/phase5/browser');
const browser = await launch();
const t = reporter();
const ctx = makeContext(`http://localhost:${port}`, browser, t);

for (const topic of topics) {
  console.log(`\n== ${topic}`);
  await (await import(`./phase5/${topic}.mjs`)).run(ctx);
}

t.ok('no console errors or warnings', ctx.problems.length === 0, JSON.stringify(ctx.problems));
await browser.close();
server.close();
process.exit(t.done());
