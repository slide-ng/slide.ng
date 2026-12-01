// Small helpers shared by the browser tests: a static server, a browser, and assertions.
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

// Serves a folder like a single-page app, on this machine only: a path without a file name extension that is no file
// is a route of the app and returns index.html; any other missing file is a 404, as in production.
// `extra(req, res)` can answer an address itself (return true) before the files are looked at.
export function serve(root, extra = () => false) {
  const types = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.ico': 'image/x-icon',
  };
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    if (extra(req, res)) return;
    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      /* not a valid address: not a file */
    }
    let file = path.join(base, pathname);
    const inside = file === base || file.startsWith(base + path.sep);
    if (!inside || !existsSync(file) || statSync(file).isDirectory()) {
      if (inside && path.extname(pathname) === '') file = path.join(base, 'index.html');
      else {
        res.statusCode = 404;
        res.end('not found');
        return;
      }
    }
    res.setHeader('content-type', types[path.extname(file)] ?? 'text/plain');
    res.end(readFileSync(file));
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })),
  );
}

// Chromium location: set CHROME_PATH to use another one (Playwright's own one is used otherwise).
// `args` adds Chromium flags (the camera and recording tests use fake devices).
export const launch = (args = []) =>
  chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', ...args],
  });

// Collects pass/fail lines and counts them.
export function reporter() {
  const r = { pass: 0, fail: 0 };
  r.ok = (name, cond, detail = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);
    cond ? r.pass++ : r.fail++;
  };
  r.done = () => {
    console.log(`\n${r.pass} passed, ${r.fail} failed`);
    return r.fail ? 1 : 0;
  };
  return r;
}
