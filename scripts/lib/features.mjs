// Looks through the deck to see which heavy features it uses, before anything is generated.
// Slidev does the same (`detectFeatures`): a deck without math never pays for KaTeX.
import { SNIPPET_LINE } from './code/snippet.mjs';
import { maskCode, readBlocks } from './fences.mjs';
import { extractMath } from './math.mjs';

// Code languages named on fences, in magic-move steps, and on `<<<` lines (by name or file extension).
export function detectLangs(text) {
  const langs = new Set();
  // Fences may be indented (inside a list or an HTML block) and may use tildes.
  for (const m of text.matchAll(/^[ \t]*(?:`{3,}|~{3,})\s*([\w#+-]+)/gm)) langs.add(m[1]);
  for (const line of text.split('\n')) {
    const m = SNIPPET_LINE.exec(line);
    if (!m) continue;
    const name = m[1];
    langs.add(m[3]?.trim() || name.split('.').pop());
  }
  return langs;
}

// Math outside code samples (a `$` in code or inline code is not math).
export function hasMath(text) {
  return extractMath(maskCode(text.replace(/^<<<.*$/gm, ''))).maths.length > 0;
}

// The fences of a text (indented, quoted or in tildes too) and its lines outside them.
const fenceInfos = (text) => readBlocks(text.split('\n')).filter((b) => b.fence);
const proseLines = (text) => readBlocks(text.split('\n')).flatMap((b) => b.lines ?? []);

// An editor: a `{monaco...}` fence (also a `<<<` line or magic-move step cannot be one) or the <slide-ng-monaco> tag.
export const hasMonaco = (text) =>
  fenceInfos(text).some((f) => /\{monaco[\w-]*\}/.test(f.info)) ||
  /<slide-ng-monaco[\s>]/.test(text) ||
  proseLines(text).some((line) => /^<<<.*\{monaco[\w-]*\}/.test(line));

// A fence with the word `twoslash` after the language.
export const hasTwoslash = (text) => fenceInfos(text).some((f) => /\btwoslash\b/.test(f.info));

export const hasMagicMove = (text) =>
  fenceInfos(text).some(
    (f) => f.mark === '`' && f.ticks >= 4 && /^(md|markdown) magic-move/.test(f.info),
  );

// `monaco` and `twoslash` are the headmatter switches for this mode: off, the fences do not count (a `<slide-ng-monaco>` tag still does).
export function detectFeatures(slides, { monaco = true, twoslash = true } = {}) {
  const text = slides.map((s) => s.content).join('\n');
  // One slide at a time, so a fence that is never closed hides nothing in the slides after it.
  const some = (has) => slides.some((s) => has(s.content));
  return {
    langs: detectLangs(text),
    math: some(hasMath),
    monaco: monaco ? some(hasMonaco) : /<slide-ng-monaco[\s>]/.test(text),
    magicMove: some(hasMagicMove),
    twoslash: twoslash && some(hasTwoslash),
  };
}
