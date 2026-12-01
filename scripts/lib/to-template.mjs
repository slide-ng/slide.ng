// Turns the markdown of ONE slide into an Angular template string.
//
// The hard part: markdown converters mangle Angular syntax (`@if (x) {`,
// `[prop]="v"`, `{{ x }}`). So we hide that syntax behind placeholders,
// run the markdown converter, then put the syntax back untouched.
import { Marked } from 'marked';
import { extractFences, slideWhere } from './fences.mjs';
import { renderFence } from './code/render-fence.mjs';
import { escapeCode, protect } from './protect.mjs';
import { extractMath, renderMath } from './math.mjs';
import { rewriteDirectives } from './directives.mjs';
import { markAlerts } from './alerts.mjs';
import { extractFootnotes, finishFootnotes } from './footnotes.mjs';
import { rewriteIcons } from './icons.mjs';
import { applyAttrSugar } from './attr-sugar.mjs';
import { htmlSlideLinks, linkRenderer } from './links.mjs';
import { shield, unshield } from './placeholders.mjs';

export { escapeCode, protect };

// The code of a fence is the author's, as written: it was shielded with the rest of the text.
const unshieldFence = (f) =>
  f.group
    ? { group: f.group.map(unshieldFence) }
    : { ...f, info: unshield(f.info), code: unshield(f.code) };

// A tag that uses Angular syntax: [x]="..", (x)="..", *x, #x or @x on it. Only an attribute's name counts: `@` or `#` inside a
// quoted value (`href="mailto:a@b.com"`, `href="/#top"`) is plain HTML.
const VALUE = `(?:\\s*=\\s*(?:"[^"\\n]*"|'[^'\\n]*'|[^\\s>"']+))?`;
const ATTR = `\\s+[^\\s=>"'/]+${VALUE}`;
const ANGULAR_TAG = `<[a-z][\\w-]*(?:${ATTR})*?\\s+[\\[(*#@][^\\s=>"']*${VALUE}(?:${ATTR})*\\s*\\/?>`;

// The tags that start an HTML block in CommonMark even with text after them on the line.
const BLOCK_TAGS = new Set(
  'address article aside blockquote body caption center col colgroup dd details dialog dir div dl dt fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li link main menu menuitem nav noframes ol optgroup option p param search section summary table tbody td tfoot th thead title tr track ul'.split(
    ' ',
  ),
);

// A tag or `@let` written over several lines (as Prettier formats a tag with many bindings) is joined into one line, so the
// rules below see it whole. Only a tag that starts its line and ends a later line with `>` or `/>` is joined.
const MULTILINE_TAG = /^([ \t]*)<([a-z][\w-]*)([^<>]*\n[^<>]*?)(\/?>)[ \t]*$/gm;
const MULTILINE_LET = /^([ \t]*)@let\b([^;]*\n[^;]*);[ \t]*$/gm;
const oneLine = (s) => s.trim().replace(/\s*\n\s*/g, ' ');
const joinLines = (md) =>
  md
    .replace(MULTILINE_TAG, (_, ws, name, attrs, end) => `${ws}<${name} ${oneLine(attrs)}${end}`)
    .replace(MULTILINE_LET, (_, ws, body) => `${ws}@let ${oneLine(body)};`);

/**
 * @param {string} markdown
 * @param {{ file?: string, root?: string, headmatter?: any, monaco?: boolean, aliases?: string[], total?: number, hiddenAliases?: string[], slide?: { no: number }, lineOf?: (pattern: RegExp, nth?: number) => string }} [ctx]
 *   file, root: where snippet paths start; headmatter: deck-wide code settings; monaco: false makes editor blocks plain
 *   code; aliases: the deck's routeAlias names, which
 *   links to slides may use; total, hiddenAliases: the slide count and the aliases of hidden slides, to warn about links
 *   that reach no slide (with `slide`, whose number the warning names); lineOf: ` (slides.md:12)` for the nth line of the
 *   slide's markdown that matches, or ''
 */
export function toTemplate(markdown, ctx = {}) {
  const kept = []; // Angular syntax we put back at the end
  const keep = (s) => `NGKEEP${kept.push(s) - 1}X`;
  // A line that is only an HTML comment is left alone by the markdown converter.
  const hide = (s) => `<!--${keep(s)}-->`;
  const marked = new Marked({
    renderer: linkRenderer({
      aliases: ctx.aliases,
      total: ctx.total,
      hidden: ctx.hiddenAliases,
      warn: ctx.slide && ((m) => console.warn(`[slides] slide ${ctx.slide.no}: ${m}`)),
    }),
  });

  // 1. Code fences and inline code are plain text: set them aside first.
  let { markdown: md, fences } = extractFences(shield(markdown), ctx);
  const inlines = [];
  // In a table row, `\|` is how a cell writes a pipe, also inside code (as in GitHub's tables).
  md = md.replace(/(?<!\\)(`+)(.+?)\1/g, (_, __, code, at, all) => {
    const row = /^[ \t]*\|/.test(all.slice(all.lastIndexOf('\n', at) + 1));
    return `NGCODE${inlines.push(row ? code.replace(/\\\|/g, '|') : code) - 1}X`;
  });

  // An HTML comment is kept as written: Angular syntax in it is not rewritten, and its `-->` stays the only one.
  const comments = [];
  md = md.replace(
    /<!--[\s\S]*?-->/g,
    (comment) =>
      `<!--NGCOMMENT${comments.push(comment.replace(/NG(?:CODE|FENCE)\d+X/g, '')) - 1}X-->`,
  );

  // A type in prose, `Promise<void>` or `Map<string, number>`, is text, not a tag (Angular would stop at `</p>`): a word right
  // before `<` and a type name inside mark it.
  md = md.replace(
    /(\w)<((?:void|string|number|boolean|any|unknown|never|null|undefined|object|[A-Z]\w*)(?:\[\])?(?:\s*,\s*[\w[\]]+)*)>/g,
    '$1&lt;$2&gt;',
  );

  // Math is cut out too, so markdown does not read the `_` and `*` in formulas.
  const math = extractMath(md);
  md = math.markdown;

  // Footnote definitions are cut out here and listed again at the end.
  const footnotes = extractFootnotes(md, ctx.footnoteDefs);
  md = footnotes.markdown;

  // 2. Hide Angular syntax. The Vue-like forms of slide-ng-mark and slide-ng-motion, and icon tags, are rewritten into plain HTML first.
  // A line of only non-breaking spaces (a Slidev deck's spacer) is an empty paragraph in markdown-it, which takes no room;
  // marked would keep it as a line of text. Make it a blank line, as it looks.
  md = md.replace(/^[ \t]*\u00a0[ \t\u00a0]*$/gm, '');
  md = rewriteIcons(rewriteDirectives(joinLines(md)));
  md = md.replace(/^[ \t]*(\}[ \t]*)?(@\w+.*\{|\})[ \t]*$/gm, hide); // @if (..) {   }   } @else {
  md = md.replace(/^[ \t]*@let\s.*;[ \t]*$/gm, hide); // @let x = 1;
  // A tag alone on a line. An opening tag becomes a placeholder tag, so that (like the same tag without bindings) it starts an HTML
  // block and the lines up to the next empty line stay as they are; a self-closing tag becomes a comment.
  md = md.replace(new RegExp(`^[ \\t]*${ANGULAR_TAG}[ \\t]*$`, 'gm'), (line) =>
    /\/>[ \t]*$/.test(line) ? hide(line) : `<ngkeep${kept.push(line) - 1}>`,
  );
  // A tag that starts a line with more after it: a block element (`<div [x]>..`) starts an HTML block, as in markdown;
  // any other tag (`<span [title]>..`, a component) stays in the paragraph.
  md = md.replace(
    new RegExp(`^([ \\t]*)(${ANGULAR_TAG})(?=[ \\t]*\\S)`, 'gm'),
    (_, ws, tag) =>
      ws + (BLOCK_TAGS.has(/^<([\w-]+)/.exec(tag)[1].toLowerCase()) ? hide(tag) : keep(tag)),
  );
  md = md.replace(new RegExp(ANGULAR_TAG, 'g'), keep); // tag inside a paragraph
  // {{ interpolation }}; `\|` (how a table cell writes a pipe) is a plain `|` for Angular
  md = md.replace(/\{\{[\s\S]*?\}\}/g, (m) => keep(m.replace(/\\\|/g, '|')));

  // 3. Markdown -> HTML, then make the remaining braces and @ harmless.
  let html = protect(applyAttrSugar(markAlerts(marked.parse(md, { async: false }))));
  // An <a href="/3"> written as HTML goes to the slide as a markdown link does (code is still set aside here).
  html = htmlSlideLinks(html, {
    aliases: ctx.aliases,
    total: ctx.total,
    hidden: ctx.hiddenAliases,
    hash: ctx.headmatter?.routerMode === 'hash',
    warn:
      ctx.slide &&
      ((m, at) => {
        // The line of that <a> in the markdown: the nth one with this href.
        const href = at.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const where =
          ctx.lineOf?.(new RegExp(`href\\s*=\\s*["']?${href}(?=["'\\s>])`), at.nth) ?? '';
        console.warn(`[slides] slide ${ctx.slide.no}${where}: ${m}`);
      }),
  });
  // Angular decodes `&#123;&#123;` back to `{{` and reads an interpolation: the first brace of a pair is written as one.
  html = html.replace(/&#123;(?=&#123;)/g, "{{ '{' }}");
  html = finishFootnotes(html, footnotes.notes, (note) =>
    protect(marked.parseInline(note, { async: false })),
  );

  // 4. Put everything back.
  const mathAt = (item) => renderMath(item, () => slideWhere(ctx, item.latex));
  html = html.replace(/<p>NGMATH(\d+)X<\/p>/g, (_, i) => mathAt(math.maths[+i]));
  html = html.replace(/NGMATH(\d+)X/g, (_, i) => mathAt(math.maths[+i]));
  html = html.replace(
    /NGCODE(\d+)X/g,
    (_, i) => `<code ngNonBindable>${escapeCode(inlines[+i])}</code>`,
  );
  html = html
    .replace(/<ngkeep(\d+)>/g, (_, i) => kept[+i])
    .replace(/<!--NGKEEP(\d+)X-->/g, (_, i) => kept[+i])
    .replace(/<!--NGCOMMENT(\d+)X-->/g, (_, i) => comments[+i])
    .replace(/NGKEEP(\d+)X/g, (_, i) => kept[+i]);
  // The code samples go in last, in one pass, so nothing reads the words in them. A bare placeholder is in a tight list item.
  html = html.replace(/<p>NGFENCE(\d+)X<\/p>|NGFENCE(\d+)X/g, (_, a, b) =>
    renderFence(unshieldFence(fences[+(a ?? b)]), ctx),
  );
  return unshield(html);
}
