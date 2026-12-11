// The generator swaps pieces of a slide for words like `NGFENCE0X` and back. A slide that writes one of those words
// itself (a deck about the generator) must not have it replaced: `NG` gets a control character after it on the way in,
// which stops the match, and the character is dropped on the way out.
const WORD = /NG(?=(?:FENCE|CODE|KEEP|COMMENT|MATH|FOOT|ESC)\d+X)/g;

export const shield = (text) => text.replace(WORD, 'NG\u0001');
export const unshield = (text) => text.replaceAll('\u0001', '');
