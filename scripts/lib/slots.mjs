// Slot sugar: a line with only `::name::` starts the named slot `name` (Slidev has the same syntax).
// Everything before the first marker belongs to the `default` slot, and `::default::` can switch back to it.
import { readBlocks } from './fences.mjs';

const MARKER = /^::\s*([\w.\-:]+)\s*::\s*$/;

// Returns [[name, markdown], ...] in order of first appearance. Always starts with `default`.
export function splitSlots(markdown) {
  const slots = new Map([['default', []]]);
  let name = 'default';
  // a `::x::` inside a code sample is just text
  for (const block of readBlocks(markdown.split('\n'))) {
    if (block.fence) {
      slots.get(name).push(...block.raw);
      continue;
    }
    for (const line of block.lines) {
      const marker = MARKER.exec(line);
      if (marker) {
        name = marker[1];
        if (!slots.has(name)) slots.set(name, []);
      } else {
        slots.get(name).push(line);
      }
    }
  }
  return [...slots].map(([n, lines]) => [n, lines.join('\n')]);
}
