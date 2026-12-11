// Changes slides.md (or a file it imports) on request of the page: a slide-ng-drag moved, or the side editor saved.
// The page only says "slide 3"; which file and which lines is found here, from the parser. A path never comes from a request.
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { parseDeck } from '../lib/parse-deck.mjs';
import { deckInLanguage, languageDeck } from '../lib/languages.mjs';
import { confine, safeWrite } from './auth.mjs';
import { assertNoWidening } from './escalation.mjs';
import { HttpError } from './http-error.mjs';
import {
  dragEdit,
  escapeNote,
  noteOf,
  replaceNote,
  replaceSource,
  sourceOf,
} from './slide-source.mjs';

/**
 * The deck as the page shows it: the entry file, or with `lang` (a deck with `languages`, the page is in another language)
 * the slides of that language paired with the entry file's, so a slide the translation lacks is the entry file's slide
 * there too, as on the page. Only a tag of the entry file's own `languages` names a file; a path never comes from a request.
 */
export async function deckFor(ctx, lang) {
  const deck = await parseDeck(ctx.entry);
  if (!lang) return deck;
  if (!(await languageDeck(deck, lang))) throw new HttpError(404, 'no such language');
  return deckInLanguage(deck, lang);
}

/** The slide, the markdown file it is in, and that file's text, read now. */
async function locate(ctx, no, deck = undefined, lang = undefined) {
  if (!Number.isInteger(no) || no < 1) throw new HttpError(400, 'bad slide number');
  deck ??= await deckFor(ctx, lang);
  const slide = deck.slides[no - 1];
  if (!slide?.source) throw new HttpError(404, 'no such slide');
  const file = confine(ctx.root, relative(ctx.root, slide.source.filepath), {
    write: true,
  });
  if (!file || !file.endsWith('.md') || !existsSync(file))
    throw new HttpError(403, 'this slide is not in a file of the project');
  return {
    slide: { ...slide.source, content: slide.content },
    file,
    text: readFileSync(file, 'utf8'),
  };
}

// `before` is the text the edit was made from. The file is read again right before the write (no await between): a save
// made by the person's editor in the meantime is not written over (409).
async function save(ctx, file, before, result) {
  if (result.error) throw new HttpError(422, result.error);
  await assertNoWidening(ctx, file, result.text);
  if (readFileSync(file, 'utf8') !== before)
    throw new HttpError(409, 'slides.md changed while the edit was prepared, nothing was written');
  safeWrite(file, result.text);
}

/**
 * A slide-ng-drag element was moved: write its new place. `base` is the slide's text as the page last read it (as for
 * `writeSlide`); when the file has another text for slide `no` now, the site may be in another slide, so nothing is written (409).
 */
export async function writeDrag(ctx, no, site, pos, base, lang) {
  const { slide, file, text } = await locate(ctx, no, undefined, lang);
  if (typeof base === 'string' && sourceOf(text, slide) !== base)
    throw new HttpError(409, `slide ${no} changed in the file since the page read it`);
  await save(ctx, file, text, dragEdit(text, slide, site, pos));
}

/** The raw markdown of a slide for the side editor. */
export async function readSlide(ctx, no, lang) {
  const { slide, text } = await locate(ctx, no, undefined, lang);
  return sourceOf(text, slide);
}

/**
 * The side editor saved: replace the slide's lines. `base` is the slide's text as the editor last read it; when the file
 * changed since (another editor, git, the MCP server inserted a slide before it), slide `no` may be another slide now, so
 * nothing is written (409).
 */
export async function writeSlide(ctx, no, raw, base, lang) {
  const { slide, file, text } = await locate(ctx, no, undefined, lang);
  if (typeof base === 'string' && sourceOf(text, slide) !== base)
    throw new HttpError(409, `slide ${no} changed in the file since the editor read it`);
  await save(ctx, file, text, replaceSource(text, slide, raw));
}

/** The notes of all slides as written in the files ('' for none; null for a slide outside the project's files), for the notes editor. */
export async function readNotes(ctx, lang) {
  const deck = await deckFor(ctx, lang);
  const notes = [];
  for (let no = 1; no <= deck.slides.length; no++) {
    try {
      const { slide, text } = await locate(ctx, no, deck);
      notes.push(noteOf(sourceOf(text, slide)));
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      notes.push(null);
    }
  }
  return notes;
}

/**
 * The overview or the notes editor saved a note. `base` is the note as the page last read it; when the file has another note
 * now (an edit elsewhere, or slide `no` became another slide), nothing is written (409).
 */
export async function writeNote(ctx, no, note, base, lang) {
  const { slide, file, text } = await locate(ctx, no, undefined, lang);
  const raw = sourceOf(text, slide);
  // A `-->` in the note is written `-- >` (replaceNote); a base that had one was written that way too.
  if (typeof base === 'string' && noteOf(raw) !== base.trim() && noteOf(raw) !== escapeNote(base))
    throw new HttpError(409, `the note of slide ${no} changed in the file since the page read it`);
  await save(ctx, file, text, replaceSource(text, slide, replaceNote(raw, note)));
}
