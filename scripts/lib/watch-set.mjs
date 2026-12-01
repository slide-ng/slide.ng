// What the dev server watches for a deck: files through their folders, and whole folders. Only adds: a run says what it read
// as soon as it has read it, even a run that then fails, so that fixing a file it read starts the next run.
import { basename, dirname, join } from 'node:path';
import { configFiles } from './deck-config.mjs';
import { ROOT_FOLDERS } from './roots.mjs';

/** The files of the deck's own folder that are read besides the markdown, watched even before they exist. */
export const deckFiles = (root) => [
  ...configFiles(root),
  join(root, 'index.html'),
  join(root, 'uno.config.mjs'),
  join(root, 'theme.json'),
];

// A theme or addon folder as a whole, and only the known folders of the deck's own folder (the rest of it is the deck's files,
// `node_modules` and so on). A known folder that is not there yet is watched for too.
export const rootFolders = (roots) =>
  roots
    .filter((r) => r.dir)
    .flatMap((r) => (r.kind === 'deck' ? ROOT_FOLDERS.map((f) => join(r.dir, f)) : [r.dir]));

/**
 * @param {(dir: string, onEvent: (folder: string, name: string | null) => void, options?: { tree?: boolean }) => unknown} watchFolder
 * @param {() => void} onChange
 */
export function createWatchSet(watchFolder, onChange) {
  // A file is watched through its folder: an editor that saves by writing a new file and renaming it over the old one ends a
  // watch on the file itself. Folders are watched one by one (lib/watch-folder.mjs).
  const names = new Map(); // folder -> the file names wanted in it
  const watched = new Set();
  return {
    /** @param {{ files?: string[], folders?: string[] }} what */
    add({ files = [], folders = [] }) {
      for (const f of files) {
        const dir = dirname(f);
        if (!names.has(dir)) {
          names.set(dir, new Set());
          watchFolder(dir, (_, name) => {
            if (!name || names.get(dir).has(name)) onChange();
          });
        }
        names.get(dir).add(basename(f));
      }
      for (const d of folders)
        if (!watched.has(d)) (watched.add(d), watchFolder(d, onChange, { tree: true }));
    },
  };
}
