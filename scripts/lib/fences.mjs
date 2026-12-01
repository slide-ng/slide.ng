// Finds the code fences in a slide's markdown and sets them aside, so the markdown
// converter never sees them. Also expands `<<< file` snippet lines and `::code-group` blocks,
// which are made of fences. Each one is replaced by a line `NGFENCE<n>X`.
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { SNIPPET_LINE, resolveSnippet } from './code/snippet.mjs';
import { OutsideRootError } from './outside-root.mjs';

// A fence is 3 or more backticks or tildes. It may be indented (inside a list item) or quoted (`> `, an alert), and ends at
// a line of the same mark that is at least as long; one that is never closed runs to the end, as in markdown. The info
// string of a backtick fence has no backtick, so a line that starts with an inline ``` span is text.
const OPEN = /^((?:[ \t]*>[ \t]?)*)([ \t]*)(`{3,}|~{3,})(.*)$/;
const CLOSE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
const QUOTE = /^[ \t]*>[ \t]?/;
const GROUP_OPEN = /^:{2,}code-group[ \t]*$/;
const GROUP_CLOSE = /^:{2,}[ \t]*$/;

/**
 * The lines cut into blocks: `{ lines }` for text, and for a fence `{ fence: true, quote, indent, mark, ticks, info, raw, body }`
 * (`raw` are its lines as written, `body` the code without the quote and the indent). This is the one reader of "is this code?":
 * every scanner of markdown goes through it.
 */
export function readBlocks(lines) {
  const blocks = [];
  let text = null;
  let open = null;
  for (const raw of lines) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (open) {
      let rest = line;
      for (let i = 0; i < open.depth && rest !== null; i++)
        rest = QUOTE.test(rest) ? rest.replace(QUOTE, '') : null;
      if (rest !== null) {
        open.raw.push(raw);
        const close = CLOSE.exec(rest);
        if (close && close[1][0] === open.mark && close[1].length >= open.ticks) {
          blocks.push(open);
          open = null;
        } else
          open.body.push(
            rest.startsWith(open.indent) ? rest.slice(open.indent.length) : rest.trimStart(),
          );
        continue;
      }
      blocks.push(open); // a line that leaves the quote ends the fence
      open = null;
    }
    const m = OPEN.exec(line);
    if (m && !(m[3][0] === '`' && m[4].includes('`'))) {
      const [, quote, indent, ticks, info] = m;
      text = null;
      open = {
        fence: true,
        quote,
        indent,
        depth: quote.split('>').length - 1,
        mark: ticks[0],
        ticks: ticks.length,
        info: info.trim(),
        raw: [raw],
        body: [],
      };
      continue;
    }
    if (!text) blocks.push((text = { lines: [] }));
    text.lines.push(raw);
  }
  if (open) blocks.push(open);
  return blocks;
}

/** The markdown with fences and inline code blanked (every offset and line stays), for scanners that look for markup. */
export function maskCode(markdown, { inline = true } = {}) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return readBlocks(markdown.split('\n'))
    .map((b) => {
      const text = (b.fence ? b.raw : b.lines).join('\n');
      if (b.fence) return blank(text);
      return inline ? text.replace(/(`+)(?!`)[^\n]+?\1/g, blank) : text;
    })
    .join('\n');
}

// ctx: { file, root } say where `<<<` paths start from.
export function extractFences(markdown, ctx = {}) {
  const fences = [];
  const out = [];
  let group = null; // the code group being read: its fences so far
  let lost = []; // text between the fences of the group, put back if the group is never closed

  // A fence in a quote is set aside as a quoted line, with quoted empty lines around it, so the quote goes on.
  const finish = (fence, prefix = '', quote = '') => {
    if (group) group.push(fence);
    else {
      const edge = quote.trimEnd();
      out.push(`${edge}\n${prefix}NGFENCE${fences.push(fence) - 1}X\n${edge}`);
    }
  };

  for (const block of readBlocks(markdown.replace(/\r/g, '').split('\n'))) {
    if (block.fence) {
      finish(
        { ticks: block.ticks, info: block.info, code: block.body.join('\n') },
        block.quote + block.indent,
        block.quote,
      );
      continue;
    }
    for (const line of block.lines) {
      if (SNIPPET_LINE.test(line)) {
        const snippet = resolveSafe(line, ctx);
        if (snippet)
          finish({
            ticks: 3,
            info: `${snippet.lang} ${snippet.meta}`.trim(),
            code: snippet.code,
            file: snippet.path,
            partial: snippet.partial,
          });
      } else if (!group && GROUP_OPEN.test(line)) {
        group = [];
      } else if (group && GROUP_CLOSE.test(line)) {
        out.push(`\nNGFENCE${fences.push({ group }) - 1}X\n`);
        group = null;
        lost = [];
      } else if (!group) out.push(line);
      else if (line.trim()) lost.push(line); // text between the fences of a group is dropped
    }
  }
  if (group) {
    console.warn(`[slides] ${slideWhere(ctx, '::code-group')}::code-group is never closed`);
    out.push(`\nNGFENCE${fences.push({ group }) - 1}X\n`, ...lost);
  }
  return { markdown: out.join('\n'), fences };
}

// A missing file becomes a visible code block and a warning, not a crash.
function resolveSafe(line, ctx) {
  try {
    return resolveSnippet(line, ctx.file ?? 'slides.md', ctx.root ?? '.', {
      roots: ctx.roots,
      allowOutsideRoot: ctx.allowOutsideRoot,
    });
  } catch (e) {
    if (e instanceof OutsideRootError) throw e; // a deck that reads outside its folder stops the build
    console.warn(`[slides] ${slideWhere(ctx, line)}${e.message}`);
    return { code: `// ${e.message}`, lang: 'text', meta: '' };
  }
}

/**
 * `slide N (parts/a.md:12): ` for a warning about the slide being generated: its number and the line of the file that has
 * `text` (the first line of it that is found), or less when that is not known.
 * @param {{ file?: string, root?: string, slide?: { no: number, source?: { filepath?: string, contentStart?: number, end?: number } } }} ctx
 */
export function slideWhere(ctx, text) {
  if (!ctx.slide) return '';
  let at = '';
  if (ctx.file) {
    const name = relative(ctx.root ?? '.', ctx.file).replace(/\\/g, '/') || 'slides.md';
    let line = -1;
    try {
      const needle = String(text ?? '')
        .trim()
        .split('\n')[0]
        .trim();
      const lines = readFileSync(ctx.file, 'utf8').replace(/\r/g, '').split('\n');
      // Look in the slide's own lines first: the same text (a `\begin{aligned}`, a snippet line) may be in an earlier slide.
      const own = ctx.slide.source?.filepath === ctx.file ? ctx.slide.source : null;
      const from = own?.contentStart ?? 0;
      const to = own?.end ?? lines.length;
      if (needle) {
        line = lines.findIndex((l, i) => i >= from && i < to && l.includes(needle));
        if (line < 0) line = lines.findIndex((l) => l.includes(needle));
      }
    } catch {
      // the file is not readable: the name is enough
    }
    at = ` (${name}${line >= 0 ? `:${line + 1}` : ''})`;
  }
  return `slide ${ctx.slide.no}${at}: `;
}
