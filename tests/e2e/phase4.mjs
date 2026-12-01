// `npm run test:e2e` (fifth part): builds tests/e2e/phase4/slides.md and checks the /print page in a real browser.
// `node tests/e2e/phase4.mjs print` runs one topic.
import { launch, reporter, serve } from './browser.mjs';
import { buildDecks } from './deck.mjs';
import { makeContext, topicsToRun } from './helpers.mjs';

const topics = topicsToRun(['print', 'clicks']);
await buildDecks([['phase4', 'tests/e2e/phase4/slides.md']]);
const { server, port } = await serve('dist/phase4/browser');
const browser = await launch();
const t = reporter();
const ctx = makeContext(`http://localhost:${port}`, browser, t);

for (const topic of topics) {
  console.log(`\n== ${topic}`);
  await (await import(`./phase4/${topic}.mjs`)).run(ctx);
}

t.ok('no console errors or warnings', ctx.problems.length === 0, JSON.stringify(ctx.problems));
await browser.close();
server.close();
process.exit(t.done());
