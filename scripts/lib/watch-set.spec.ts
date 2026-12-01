import { createWatchSet, deckFiles, rootFolders } from './watch-set.mjs';

type Callback = (folder: string, name: string | null) => void;

function fake() {
  const watches: Array<{ dir: string; callback: Callback; tree?: boolean }> = [];
  const changes: string[] = [];
  const set = createWatchSet(
    (dir: string, callback: Callback, options?: { tree?: boolean }) =>
      watches.push({ dir, callback, tree: options?.tree }),
    () => changes.push('change'),
  );
  return { set, watches, changes };
}

describe('createWatchSet', () => {
  it('passes a change of a file that was added, and only of those in its folder', () => {
    const { set, watches, changes } = fake();
    set.add({ files: ['/deck/slides.md', '/deck/part.md'] });
    expect(watches.map((w) => w.dir)).toEqual(['/deck']);
    watches[0].callback('/deck', 'part.md');
    watches[0].callback('/deck', 'notes.txt');
    watches[0].callback('/deck', null);
    expect(changes.length).toBe(2);
  });
  it('lets a file added later through, in a folder that is watched already', () => {
    const { set, watches, changes } = fake();
    set.add({ files: ['/deck/slides.md'] });
    watches[0].callback('/deck', 'part.md');
    expect(changes.length).toBe(0);
    set.add({ files: ['/deck/part.md'] });
    watches[0].callback('/deck', 'part.md');
    expect(watches.length).toBe(1);
    expect(changes.length).toBe(1);
  });
  it('watches a folder once, whole, with its folders below', () => {
    const { set, watches } = fake();
    set.add({ folders: ['/theme', '/deck/components'] });
    set.add({ folders: ['/theme'] });
    expect(watches).toEqual([
      expect.objectContaining({ dir: '/theme', tree: true }),
      expect.objectContaining({ dir: '/deck/components', tree: true }),
    ]);
  });
});

describe('what a deck needs watched', () => {
  it('names the files of the deck folder that are read besides the markdown', () => {
    const files = deckFiles('/deck');
    expect(files).toEqual(
      expect.arrayContaining([
        '/deck/slide-ng.config.yaml',
        '/deck/index.html',
        '/deck/uno.config.mjs',
        '/deck/theme.json',
      ]),
    );
  });
  it('takes a theme folder whole and only the known folders of the deck', () => {
    const folders = rootFolders([
      { kind: 'theme', dir: '/theme' },
      { kind: 'deck', dir: '/deck' },
    ]);
    expect(folders).toContain('/theme');
    expect(folders).toContain('/deck/components');
    expect(folders).not.toContain('/deck');
  });
});
