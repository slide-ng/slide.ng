import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  applyTitleTemplate,
  dropDevOnly,
  describe as describeInfo,
  faviconHref,
  headParts,
  pageTitle,
  renderIndexHtml,
} from './head.mjs';

const template =
  '<!doctype html>\n<html lang="en">\n<head>\n  <title>slide.ng</title>\n  <link rel="icon" type="image/x-icon" href="favicon.ico">\n</head>\n<body></body>\n</html>';

describe('titles', () => {
  it('puts the title into the template', () => {
    expect(applyTitleTemplate('%s - Talk', 'Intro')).toBe('Intro - Talk');
    expect(applyTitleTemplate(undefined, 'Intro')).toBe('Intro');
    expect(pageTitle({ title: 'My deck', titleTemplate: '%s | me' })).toBe('My deck | me');
    expect(pageTitle({})).toBe('slide.ng');
  });
  it('keeps a dollar sign in the title as written', () => {
    expect(applyTitleTemplate('%s | Talk', 'Save $$ and $&')).toBe('Save $$ and $& | Talk');
    expect(pageTitle({ title: 'Save $$', titleTemplate: '%s | Talk' })).toBe('Save $$ | Talk');
  });
});

describe('the description from info', () => {
  it('drops only the marks of markdown, not # or _ in words', () => {
    expect(describeInfo('Buluşma #42, C# ve snake_case')).toBe('Buluşma #42, C# ve snake_case');
    expect(describeInfo('## About ##\n\n> A **bold** `talk`\n- one\n- two\n\n---\n2 > 1')).toBe(
      'About A bold talk one two 2 > 1',
    );
  });
});

describe('faviconHref', () => {
  it('takes web addresses and public files, and refuses script addresses', () => {
    expect(faviconHref('https://x.test/i.png')).toBe('https://x.test/i.png');
    expect(faviconHref('/logo.svg')).toBe('logo.svg');
    expect(faviconHref('icons/a.png')).toBe('icons/a.png');
    expect(faviconHref('javascript:alert(1)')).toBeNull();
    expect(faviconHref('//evil.test/x.png')).toBeNull();
  });
});

describe('headParts', () => {
  it('makes description, author, keywords and the Open Graph basics', () => {
    const p = headParts({
      title: 'T',
      info: '## Hello *world*\n\nmore',
      author: 'Me',
      keywords: ['a', 'b'],
    });
    expect(p.tags).toContain('<meta name="description" content="Hello world more">');
    expect(p.tags).toContain('<meta name="author" content="Me">');
    expect(p.tags).toContain('<meta name="keywords" content="a, b">');
    expect(p.tags).toContain('<meta property="og:title" content="T">');
    expect(p.tags).toContain('<meta property="og:description" content="Hello world more">');
  });
  it('maps seoMeta keys to og: and twitter: tags, and lets them win over the defaults', () => {
    const p = headParts({
      title: 'T',
      seoMeta: {
        ogTitle: 'Other',
        ogUrl: 'https://x.test',
        twitterCard: 'summary_large_image',
        twitterSite: '@me',
        ogImageWidth: 1200,
      },
    });
    expect(p.tags).toContain('<meta property="og:title" content="Other">');
    expect(p.tags).toContain('<meta property="og:url" content="https://x.test">');
    expect(p.tags).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(p.tags).toContain('<meta name="twitter:site" content="@me">');
    expect(p.tags).toContain('<meta property="og:image:width" content="1200">');
  });
  it('uses the chosen og image address, and nothing for `auto` without one', () => {
    expect(
      headParts({ seoMeta: { ogImage: 'auto' } }).tags.some((t: string) => t.includes('og:image')),
    ).toBe(false);
    expect(
      headParts({ seoMeta: { ogImage: 'auto' } }, { ogImage: 'https://x.test/og-image.png' }).tags,
    ).toContain('<meta property="og:image" content="https://x.test/og-image.png">');
    expect(headParts({ seoMeta: { ogImage: 'https://x.test/a.png' } }).tags).toContain(
      '<meta property="og:image" content="https://x.test/a.png">',
    );
  });
  it('warns about unknown seoMeta keys', () => {
    const warnings: string[] = [];
    headParts({ seoMeta: { nonsense: 'x' } }, { warn: (m: string) => warnings.push(m) });
    expect(warnings[0]).toContain('nonsense');
  });
  it('escapes everything it writes', () => {
    const p = headParts({ title: '"><script>alert(1)</script>', author: 'a"b<c', info: 'x"y' });
    expect(p.tags.join('')).not.toContain('<script>');
    expect(p.tags).toContain('<meta name="author" content="a&quot;b&lt;c">');
  });
  it('records the router mode, so `export --dist` opens the build with the right addresses', () => {
    expect(headParts({ routerMode: 'memory' }).tags).toContain(
      '<meta name="slide-ng-router-mode" content="memory">',
    );
    expect(headParts({}).tags).toContain('<meta name="slide-ng-router-mode" content="history">');
  });
  it('adds the manifest link for pwa', () => {
    expect(headParts({}, { pwa: true }).tags).toContain(
      '<link rel="manifest" href="manifest.webmanifest">',
    );
  });
});

describe('dropDevOnly', () => {
  it("takes the dev server's early-keys script and its comment out of src/index.html, and nothing else", () => {
    const page = readFileSync('src/index.html', 'utf8');
    const out = dropDevOnly(page);
    expect(page).toContain('slideNgEarlyKeys');
    expect(out).not.toContain('slideNgEarlyKeys');
    expect(out).not.toContain('notes-edit');
    expect(out).not.toContain('<script');
    expect(out).toContain('<base href="/" />\n    <meta name="viewport"');
    expect(out).toContain('<!-- Shown only when the app takes more than a second');
  });
});

describe('renderIndexHtml', () => {
  it('sets lang, htmlAttrs, title, favicon and tags', () => {
    const html = renderIndexHtml(
      template,
      headParts({
        title: 'A & B',
        lang: 'fr',
        htmlAttrs: { 'data-x': '1', class: 'dark' },
        favicon: '/fav.png',
        author: 'me',
      }),
    );
    expect(html).toContain('<html lang="fr" data-x="1" class="dark">');
    expect(html).toContain('<title>A &amp; B</title>');
    expect(html).toContain('<link rel="icon" href="fav.png" type="image/png">');
    expect(html).not.toContain('favicon.ico');
    expect(html).toContain('<meta name="author" content="me">');
  });
  it('writes dollar signs in the title, the description and the attributes as they are', () => {
    const html = renderIndexHtml(
      template,
      headParts({
        title: 'Save $$ today, $& and $`',
        info: 'Costs $5 and $& end',
        htmlAttrs: { 'data-price': '$$5' },
      }),
    );
    expect(html).toContain('<title>Save $$ today, $&amp; and $`</title>');
    expect(html).toContain('content="Costs $5 and $&amp; end"');
    expect(html).toContain('data-price="$$5"');
    expect(html.match(/<\/head>/g)?.length).toBe(1);
    expect(html.match(/<title>/g)?.length).toBe(1);
  });
  it('keeps the template icon without a favicon, and drops bad attribute names', () => {
    const warnings: string[] = [];
    const html = renderIndexHtml(
      template,
      headParts({ htmlAttrs: { onload: 'x()', 'bad name': 1, ok: 'y' } }),
      (m: string) => warnings.push(m),
    );
    expect(html).toContain('favicon.ico');
    expect(html).toContain('<html lang="en" ok="y">');
    expect(warnings.length).toBe(2);
  });
  it('turns a right-to-left language around, unless htmlAttrs.dir says otherwise', () => {
    expect(renderIndexHtml(template, headParts({ lang: 'ar' }))).toContain(
      '<html lang="ar" dir="rtl">',
    );
    expect(renderIndexHtml(template, headParts({ lang: 'he-IL' }))).toContain('dir="rtl"');
    expect(renderIndexHtml(template, headParts({ lang: 'tr' }))).not.toContain('dir=');
    expect(
      renderIndexHtml(template, headParts({ lang: 'fa', htmlAttrs: { dir: 'ltr' } })),
    ).toContain('<html lang="fa" dir="ltr">');
  });
  it('writes lang in the usual spelling', () => {
    expect(renderIndexHtml(template, headParts({ lang: 'pt_br' }))).toContain(
      '<html lang="pt-BR">',
    );
    expect(renderIndexHtml(template, headParts({ lang: 'zh-hant-tw' }))).toContain(
      '<html lang="zh-Hant-TW">',
    );
  });
});
