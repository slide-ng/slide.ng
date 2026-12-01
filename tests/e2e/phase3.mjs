// `npm run test:e2e` (fourth part): builds tests/e2e/phase3/slides.md (presenter, drawing, drag, camera ...)
// and checks it in a real browser, one file per topic. `node tests/e2e/phase3.mjs sync` runs one topic.
import { launch, reporter, serve } from './browser.mjs';
import { buildDecks } from './deck.mjs';
import { makeContext, topicsToRun } from './helpers.mjs';

const topics = topicsToRun([
  'sync',
  'sync-mode',
  'presenter',
  'panes',
  'laser',
  'drawing',
  'camera',
  'settings',
  'drag',
  'progress',
  'overview',
  'layout',
  'preload',
  'click-preview',
]);
// The decks are built one after the other; the generated files of the normal deck are put back at the end.
// The second has its own size, zoom, hash routing and the four layer components (its own layers/ folder), the third has
// pictures on most slides and `preloadImages: { ahead: 2 }`, the fourth has every kind of click (the click preview).
await buildDecks([
  ['phase3', 'tests/e2e/phase3/slides.md'],
  ['phase3-layout', 'tests/e2e/phase3/layout/slides.md'],
  ['phase3-preload', 'tests/e2e/phase3/preload/slides.md'],
  ['phase3-clicks', 'tests/e2e/phase3/clicks/slides.md'],
]);
// The deck says `download: true`, so the page asks for the PDF it offers (slides-export.pdf) and finds out there is none
// next to it (settings.mjs). The answer is no PDF but not a 404, which the browser would write to the console.
const { server, port } = await serve('dist/phase3/browser', (req, res) => {
  if (req.url.split('?')[0] !== '/slides-export.pdf') return false;
  res.setHeader('content-type', 'text/plain');
  res.end('no pdf');
  return true;
});
const layoutServer = await serve('dist/phase3-layout/browser');
const preloadServer = await serve('dist/phase3-preload/browser');
const clicksServer = await serve('dist/phase3-clicks/browser');
// Fake camera, microphone and screen so the recording tests can run without devices.
const browser = await launch([
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--auto-select-desktop-capture-source=Entire screen',
  '--enable-usermedia-screen-capturing',
  // Another machine for the sync menu (sync-mode.mjs): a host name that is not localhost, served here.
  '--host-resolver-rules=MAP remote.test 127.0.0.1',
  '--proxy-bypass-list=remote.test',
]);
const t = reporter();
const ctx = makeContext(`http://localhost:${port}`, browser, t);
const layoutCtx = makeContext(`http://localhost:${layoutServer.port}`, browser, t);
const preloadCtx = makeContext(`http://localhost:${preloadServer.port}`, browser, t);
const clicksCtx = makeContext(`http://localhost:${clicksServer.port}`, browser, t);
const contexts = { layout: layoutCtx, preload: preloadCtx, 'click-preview': clicksCtx };

for (const topic of topics) {
  const { run } = await import(`./phase3/${topic}.mjs`);
  console.log(`\n== ${topic}`);
  await run(contexts[topic] ?? ctx);
}

t.ok(
  'no console errors or warnings',
  ctx.problems.length +
    layoutCtx.problems.length +
    preloadCtx.problems.length +
    clicksCtx.problems.length ===
    0,
  JSON.stringify([
    ...ctx.problems,
    ...layoutCtx.problems,
    ...preloadCtx.problems,
    ...clicksCtx.problems,
  ]),
);
await browser.close();
server.close();
layoutServer.server.close();
preloadServer.server.close();
clicksServer.server.close();
process.exit(t.done());
