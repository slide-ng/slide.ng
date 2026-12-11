// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HtmlParser } from '@angular/compiler';
import { toTemplate } from './to-template.mjs';
import { initHighlighter } from './code/highlighter.mjs';

beforeAll(() => initHighlighter({ langs: ['ts', 'html', 'md'] }));

// The words of some HTML, without the tags.
const text = (html: string) => html.replace(/<[^>]+>/g, '');

describe('toTemplate: Angular syntax is protected', () => {
  it('keeps {{ interpolation }} as written', () => {
    expect(toTemplate('Count is {{ count() + 1 }}.')).toContain(
      '<p>Count is {{ count() + 1 }}.</p>',
    );
  });
  it('keeps @if blocks as written', () => {
    const html = toTemplate('@if (a > 1) {\nbig\n} @else {\nsmall\n}');
    expect(html).toContain('@if (a > 1) {');
    expect(html).toContain('} @else {');
    expect(html).toContain('big');
  });
  it('keeps @for and @let lines', () => {
    const html = toTemplate('@let n = 3;\n\n@for (i of items; track i) {\n{{ i }}\n}');
    expect(html).toContain('@let n = 3;');
    expect(html).toContain('@for (i of items; track i) {');
  });
  it('keeps tags with bindings, events and template references untouched', () => {
    const html = toTemplate('<app-counter #c [start]="5" (changed)="x = $event" />');
    expect(html).toContain('<app-counter #c [start]="5" (changed)="x = $event" />');
  });
  it('keeps a binding tag that sits inside a paragraph', () => {
    expect(toTemplate('Hello <b [class.x]="a">there</b>')).toContain('<b [class.x]="a">');
  });
  it('still renders markdown around it', () => {
    expect(toTemplate('**bold** {{ x }}')).toContain('<strong>bold</strong> {{ x }}');
  });
});

describe('toTemplate: plain text is made safe', () => {
  it('treats a line of only non-breaking spaces as blank', () => {
    expect(toTemplate('# A\n\u00a0\n\ntext')).toBe('<h1>A</h1>\n<p>text</p>\n');
  });
  it('leaves a link alone whose @ or # is only in an attribute value', () => {
    expect(toTemplate('Mail <a href="mailto:a@b.com">a@b.com</a> now')).toBe(
      '<p>Mail <a href="mailto:a&#64;b.com">a&#64;b.com</a> now</p>\n',
    );
    expect(toTemplate('See <a href="https://x.org/#top">https://x.org</a>')).not.toContain(
      '<a href="https://x.org">',
    );
  });
  it('escapes a lone @ and braces in normal text', () => {
    const html = toTemplate('mail me@example.com {not a block}');
    expect(html).toContain('me&#64;example.com');
    expect(html).toContain('&#123;not a block&#125;');
  });
  it('treats plain HTML attributes like slide-ng-click as normal markup', () => {
    expect(toTemplate('<div slide-ng-click="2">hi</div>')).toContain(
      '<div slide-ng-click="2">hi</div>',
    );
  });
});

describe('toTemplate: links', () => {
  const link = (md: string, aliases?: string[]) => toTemplate(md, { aliases }).trim();
  it('turns a link to a slide number into a slide link, as Slidev does', () => {
    expect(link('[to five](5)')).toBe('<p><slide-ng-link to="5">to five</slide-ng-link></p>');
    expect(link('[a](/5) [b](./5) [c](#/5)')).toBe(
      '<p><slide-ng-link to="5">a</slide-ng-link> <slide-ng-link to="5">b</slide-ng-link> <slide-ng-link to="5">c</slide-ng-link></p>',
    );
    expect(link('[**five**](5)')).toBe(
      '<p><slide-ng-link to="5"><strong>five</strong></slide-ng-link></p>',
    );
  });
  it('turns a link to a routeAlias into a slide link, and leaves other addresses', () => {
    expect(link('[p](/pricing) [q](./pricing) [r](#/pricing)', ['pricing'])).toBe(
      '<p><slide-ng-link to="pricing">p</slide-ng-link> <slide-ng-link to="pricing">q</slide-ng-link> <slide-ng-link to="pricing">r</slide-ng-link></p>',
    );
    expect(link('[a](/about) [f](/file.pdf) [n](./notes.html)', ['pricing'])).toBe(
      '<p><a href="/about">a</a> <a href="/file.pdf">f</a> <a href="./notes.html">n</a></p>',
    );
  });
  it('turns a link to a unicode or emoji routeAlias into a slide link', () => {
    expect(link('[a](./café) [b](/🚀) [c](./My%20Alias)', ['café', '🚀', 'My Alias'])).toBe(
      '<p><slide-ng-link to="café">a</slide-ng-link> <slide-ng-link to="🚀">b</slide-ng-link> <slide-ng-link to="My Alias">c</slide-ng-link></p>',
    );
  });
  it('warns about a link to a slide that is not there, naming the slide', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = { aliases: ['intro'], total: 3, hiddenAliases: ['ghost'], slide: { no: 2 } };
    toTemplate(
      '[a](99) [b](./nope) [c](./ghost) [d](/about) [e](3) [f](./intro) [g](./overview) [h](#/presenter)',
      ctx as any,
    );
    expect(warn.mock.calls.map((c) => c[0])).toEqual([
      '[slides] slide 2: the link "99" goes to slide 99, but the deck has 3 slides (it opens slide 3)',
      '[slides] slide 2: the link "./nope" names no slide (no slide has routeAlias "nope"), so it is a plain link',
      '[slides] slide 2: the link "./ghost" names the routeAlias of a slide with hide: or disabled:, which is not in the deck',
    ]);
    warn.mockRestore();
  });
  it('keeps a link to a heading of the slide an anchor', () => {
    expect(link('[r](#results) [s](./#results) [n](#5)')).toBe(
      '<p><a href="#results">r</a> <a href="#results">s</a> <a href="#5">n</a></p>',
    );
  });
  it('opens a web page in a new tab', () => {
    expect(link('[ext](https://x.org "Home") <http://y.org> mail [m](mailto:a@b.com)')).toBe(
      '<p><a href="https://x.org" title="Home" target="_blank" rel="noopener">ext</a> <a href="http://y.org" target="_blank" rel="noopener">http://y.org</a> mail <a href="mailto:a&#64;b.com">m</a></p>',
    );
  });
  it('turns an <a href="/4"> written as HTML into a slide link, and leaves other <a> as they are', () => {
    expect(link('<a href="https://x.org">x</a> <a href="5">five</a> <a href="/4">four</a>')).toBe(
      '<p><a href="https://x.org">x</a> <a href="5">five</a> <slide-ng-link to="4">four</slide-ng-link></p>',
    );
  });
});

describe('toTemplate: code is literal', () => {
  const fence = '```ts\nconst o = { a: 1 }; // @Component {{ x }} <b>\n```';
  it('escapes braces, @, {{ and < in a code fence', () => {
    const html = toTemplate(fence);
    expect(html).toContain('<pre ngNonBindable');
    expect(text(html)).toContain(
      'const o = &#123; a: 1 &#125;; // &#64;Component &#123;&#123; x &#125;&#125; &#x3C;b>',
    );
    expect(html).not.toContain('{');
    expect(html).not.toContain('@');
  });
  it('does not touch Angular syntax inside a fence', () => {
    const html = toTemplate('```html\n@if (x) {\n<app-counter [start]="1" />\n}\n```');
    expect(html).not.toContain('@if');
    expect(text(html)).toContain('&#x3C;app-counter [start]="1" />');
  });
  it('keeps a blank line and --- inside a fence', () => {
    expect(text(toTemplate('```md\na\n\n---\nb\n```'))).toContain('a\n\n---\nb');
  });
  it('makes inline code literal too', () => {
    const html = toTemplate('Use `{{ x }}` and `@if` here');
    expect(html).toContain('<code ngNonBindable>&#123;&#123; x &#125;&#125;</code>');
    expect(html).toContain('<code ngNonBindable>&#64;if</code>');
  });
  it('keeps the lines inside a wrapper tag with bindings as they are, like the same tag without them', () => {
    const md = '<card-frame [accent]="true">\n<b card-title>T</b>\nbody\n</card-frame>';
    expect(toTemplate(md)).toBe(
      '<card-frame [accent]="true">\n<b card-title>T</b>\nbody\n</card-frame>',
    );
    expect(toTemplate('<ng-template #row let-p>\n**{{ p }}**\n</ng-template>')).not.toContain(
      '<p>',
    );
  });
  it('shows a pair of escaped braces as text, not as an interpolation', () => {
    expect(toTemplate('Show \\{\\{ name \\}\\} literally.')).toBe(
      "<p>Show {{ '{' }}&#123; name &#125;&#125; literally.</p>\n",
    );
  });
  it('reads a type in prose as text and an escaped backtick as a backtick', () => {
    expect(toTemplate('It returns Promise<void> or Map<string, number>.')).toContain(
      'Promise&lt;void&gt; or Map&lt;string, number&gt;',
    );
    expect(toTemplate('Escaped \\`not code\\` here')).toBe('<p>Escaped `not code` here</p>\n');
  });
  it('draws a code fence inside a list item', () => {
    const html = toTemplate('- A shell:\n\n  ```bash\n  npm ci\n  ```\n- next');
    expect(html).toContain('<pre');
    expect(html).not.toContain('NGFENCE');
    expect(html).not.toContain('<code>`</code>');
  });
  it('keeps an inline tag with a binding at the start of a line in its paragraph', () => {
    expect(toTemplate(`<span [title]="'x'">A</span>\n\n<span [title]="'y'">B</span>`)).toBe(
      `<p><span [title]="'x'">A</span></p>\n<p><span [title]="'y'">B</span></p>\n`,
    );
  });
  it('joins a tag or @let written over several lines', () => {
    const html = toTemplate('<input\n  type="range"\n  [value]="v()"\n  (input)="set($event)"\n/>');
    expect(html).toContain('<input type="range" [value]="v()" (input)="set($event)"/>');
    expect(html).not.toContain('&lt;');
    expect(toTemplate("@let team = [\n  'a',\n  'b',\n];\n\n{{ team.length }}")).toContain(
      "@let team = [ 'a', 'b', ];",
    );
  });
  it('reads \\| in inline code of a table cell as a pipe, and keeps it elsewhere', () => {
    expect(toTemplate('| a | b |\n|---|---|\n| `x \\| y` | 1 |')).toContain(
      '<code ngNonBindable>x | y</code>',
    );
    expect(toTemplate('Escape it as `a \\| b`.')).toContain('<code ngNonBindable>a \\| b</code>');
  });
});

describe('toTemplate: highlighted code', () => {
  it('wraps the highlighted block in a slide-ng-code-block-wrapper with its ranges and options', () => {
    const html = toTemplate(
      "```ts [a.ts] {1|2} {lines:true,startLine:3,maxHeight:'80px'}\nlet a;\nlet b;\n```",
    );
    expect(html).toContain(
      '<slide-ng-code-block-wrapper ranges="1|2" title="a.ts" lines="true" startLine="3" maxHeight="80px">',
    );
    expect(html).toContain('class="shiki shiki-themes vitesse-light vitesse-dark slidev-code"');
    expect(html).toContain('--shiki-light:');
    expect(html).toContain('--shiki-dark:');
  });
  it('uses the deck-wide lineNumbers and codeCopy settings', () => {
    const html = toTemplate('```ts\nlet a;\n```', {
      headmatter: { lineNumbers: true, codeCopy: false },
    });
    expect(html).toContain('lines="true"');
    expect(html).toContain('noCopy="true"');
  });
  it('shows an unknown language as plain text, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = toTemplate('```zzz\nhello\n```');
    expect(text(html)).toContain('hello');
    expect(warn.mock.calls[0][0]).toContain('"zzz"');
    warn.mockRestore();
  });
  it('passes a ~icon~ of the title as the icon, without it in the title', () => {
    const html = toTemplate('```sh [yarn ~i-carbon:terminal~]\nyarn\n```');
    expect(html).toContain('title="yarn" icon="i-carbon:terminal"');
    expect(toTemplate('```sh [~i-carbon:terminal~]\nyarn\n```')).toContain(
      '<slide-ng-code-block-wrapper icon="i-carbon:terminal">',
    );
  });
  it('wraps a ::code-group in <slide-ng-code-group>', () => {
    const html = toTemplate(
      '::code-group\n\n```ts [a]\nlet a;\n```\n\n```ts [b]\nlet b;\n```\n\n::',
    );
    expect(html.startsWith('<slide-ng-code-group><slide-ng-code-block-wrapper')).toBe(true);
    expect(html.match(/<slide-ng-code-block-wrapper/g)).toHaveLength(2);
  });
});

describe('toTemplate: monaco: false', () => {
  it('makes {monaco}, {monaco-diff} and {monaco-run} blocks plain highlighted code', () => {
    for (const kind of ['monaco', 'monaco-diff', 'monaco-run']) {
      const html = toTemplate(`\`\`\`ts {${kind}} {lines:true}\nlet a = 1;\n\`\`\``, {
        monaco: false,
      });
      expect(html).not.toContain('<slide-ng-monaco');
      expect(html).toContain('<slide-ng-code-block-wrapper lines="true">');
      expect(text(html)).toContain('let a = 1;');
    }
  });
  it('keeps the editor when the switch is on', () => {
    expect(toTemplate('```ts {monaco}\nlet a;\n```', { monaco: true })).toContain(
      '<slide-ng-monaco',
    );
  });
});

describe('toTemplate: twoslash', () => {
  it('adds type popups only to a block marked twoslash, and the result is safe for Angular', async () => {
    await initHighlighter({ langs: ['ts'], twoslash: true });
    const html = toTemplate(
      '```ts twoslash\nconst n = Math.max(1, 2)\n//    ^?\n```\n\n```ts\nconst m = 1\n```',
    );
    expect(html.match(/twoslash-hover/g)!.length).toBeGreaterThan(1);
    expect(html.match(/<pre /g)).toHaveLength(2);
    expect(html.split('<slide-ng-code-block-wrapper')[2]).not.toContain('twoslash-hover');
    expect(html).not.toMatch(/[{}@]/);
    await initHighlighter({ langs: ['ts', 'html', 'md'] }); // back to the plain setup for the other tests
    // The first twoslash run loads the TypeScript libraries, which is slow on a busy machine.
  }, 30_000);
});

describe('math warnings', () => {
  it('name the slide and the file and line of the formula', () => {
    const root = mkdtempSync(join(tmpdir(), 'math-'));
    const file = join(root, 'slides.md');
    const md = '# Sums\n\n$$\na = 1 \\\\\nb = 2\n$$\n';
    writeFileSync(file, `---\ntitle: x\n---\n\n${md}`);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    toTemplate(md, { file, root, slide: { no: 3 } });
    const messages = warn.mock.calls.map((c) => String(c[0]));
    warn.mockRestore();
    rmSync(root, { recursive: true });
    expect(messages.some((m) => /^\[slides\] slide 3 \(slides\.md:8\): math "a = 1/.test(m))).toBe(
      true,
    );
  });
});

describe('toTemplate: the line of an HTML link warning', () => {
  it('names the line of each <a> that is left as it is', () => {
    const md = '<a href="/3" target="_blank">a</a>\n\nText\n\n<a href=\'/3\' target="_blank">b</a>';
    const lines = md.split('\n');
    const lineOf = (pattern: RegExp, nth = 0) =>
      ` (slides.md:${lines.map((l, i) => (pattern.test(l) ? i + 1 : 0)).filter(Boolean)[nth]})`;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    toTemplate(md, { slide: { no: 2 }, lineOf });
    const calls = warn.mock.calls.map((c) => String(c[0]));
    warn.mockRestore();
    expect(calls.map((c) => c.slice(0, 32))).toEqual([
      '[slides] slide 2 (slides.md:1): ',
      '[slides] slide 2 (slides.md:5): ',
    ]);
  });
});

describe('toTemplate: what is code and what is not', () => {
  it('takes a ~~~ fence as code, so Angular syntax in it is not live', () => {
    const html = toTemplate('~~~html\n<div *ngIf="show">{{ x }}</div>\n~~~');
    expect(html).toContain('slide-ng-code-block-wrapper');
    expect(html).not.toMatch(/<div \*ngIf/);
    expect(html).not.toContain('{{ x }}');
  });
  it('renders a fence inside an alert as a code block', () => {
    const html = toTemplate('> [!NOTE]\n> Use this:\n>\n> ```ts\n> const a = { b: 1 };\n> ```');
    expect(html).toContain('markdown-alert');
    expect(html.indexOf('markdown-alert')).toBeLessThan(
      html.indexOf('slide-ng-code-block-wrapper'),
    );
    expect(html).not.toContain('`');
  });
  const parses = (html: string) => new HtmlParser().parse(html, 'slide').errors.map((e) => e.msg);
  it.each([
    ['a self-closing component', '<!--\n<app-widget [value]="v" />\n-->\n\nAfter.'],
    ['control flow', '<!--\n@if (show) {\n\n  Some **text**\n\n}\n-->\n\nAfter.'],
    ['a @let line', '<!-- TODO\n@let total = 3;\n-->\n\nAfter.'],
  ])('keeps a commented-out %s one comment', (_, md) => {
    const html = toTemplate(md);
    expect(parses(html)).toEqual([]);
    expect(html.match(/-->/g)).toHaveLength(1);
    expect(html).toContain(md.slice(0, md.indexOf('-->') + 3));
    expect(html).toContain('<p>After.</p>');
  });
  it('keeps a comment with math, a footnote and inline code in it as written', () => {
    const md = '<!-- $a$ and [^1] and `b` -->\n\nText[^1]\n\n[^1]: Note';
    const html = toTemplate(md);
    expect(html).toContain('<!-- $a$ and [^1] and  -->');
    expect(html).toContain('<sup class="footnote-ref">[1]</sup>');
  });
  it('does not read a comment sign in inline code as a comment', () => {
    expect(toTemplate('Use `<!--` and `-->` to comment.')).toContain(
      '<code ngNonBindable>&lt;!--</code>',
    );
  });
  it('leaves the generator words in the text as they are', () => {
    const html = toTemplate(
      'Words NGFENCE0X and NGMATH0X and NGFOOT1X.\n\n```txt\nNGCODE0X NGKEEP0X NGFENCE0X\n```\n\n`NGKEEP0X`',
    );
    expect(text(html)).toContain('Words NGFENCE0X and NGMATH0X and NGFOOT1X.');
    expect(html).not.toContain('undefined');
    expect(text(html).match(/NGFENCE0X/g)).toHaveLength(2);
    expect(text(html).match(/NGKEEP0X/g)).toHaveLength(2);
    expect(text(html).match(/NGCODE0X/g)).toHaveLength(1);
    expect(html).toContain('<code ngNonBindable>NGKEEP0X</code>');
    expect(html).not.toContain('\u0001');
  });
});
