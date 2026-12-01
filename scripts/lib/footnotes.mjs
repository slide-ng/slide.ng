// Footnotes: `text[^1]` and `[^1]: the note`. The notes are numbered by first use and
// listed at the bottom of the slide. The numbers are plain text (not links), because a
// `#fragment` link would make the router leave the slide.
import { maskCode } from './fences.mjs';

// `[^id]: text`, and the lines under it that are indented
const DEFINITION = /^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t).*)*)$/gm;
const cutDefinitions = (markdown, defs) =>
  markdown.replace(DEFINITION, (_, id, text) => {
    defs.set(id, text.replace(/\n[ \t]+/g, ' ').trim());
    return '';
  });

/** The definitions of a whole slide (outside code), for a slot that uses a note defined in another. @param {string} markdown */
export function footnoteDefs(markdown) {
  const defs = new Map();
  cutDefinitions(maskCode(markdown, { inline: false }), defs);
  return defs;
}

/**
 * Cuts the definitions out and leaves a placeholder where each note is used. `shared` are the definitions of the whole slide.
 * @param {string} markdown @param {Map<string, string>} [shared]
 */
export function extractFootnotes(markdown, shared = new Map()) {
  const defs = new Map(shared);
  const md = cutDefinitions(markdown, defs);
  const used = [];
  const withRefs = md.replace(/\[\^([^\]\s]+)\]/g, (whole, id) => {
    if (!defs.has(id)) return whole; // not defined: stays as written
    if (!used.includes(id)) used.push(id);
    return `NGFOOT${used.indexOf(id) + 1}X`;
  });
  return { markdown: withRefs, notes: used.map((id) => defs.get(id)) };
}

/**
 * Writes the numbers and the list. `inline` turns a note's markdown into safe HTML.
 * @param {string} html @param {string[]} notes @param {(note: string) => string} inline
 */
export function finishFootnotes(html, notes, inline) {
  // The class names and the `[1]` are markdown-it-footnote's (Slidev's), so CSS written for them applies.
  html = html.replace(/NGFOOT(\d+)X/g, '<sup class="footnote-ref">[$1]</sup>');
  if (!notes.length) return html;
  const items = notes.map((n) => `<li class="footnote-item">${inline(n)}</li>`).join('');
  return `${html}\n<hr class="footnotes-sep" /><section class="footnotes"><ol class="footnotes-list">${items}</ol></section>`;
}
