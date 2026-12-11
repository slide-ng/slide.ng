import {
  detectFeatures,
  detectLangs,
  hasMagicMove,
  hasMath,
  hasMonaco,
  hasTwoslash,
} from './features.mjs';

describe('detectLangs', () => {
  it('reads indented and tilde fences', () => {
    expect([...detectLangs('<div>\n\n  ```sh\nls\n  ```\n\n~~~rust\nfn\n~~~\n')].sort()).toEqual([
      'rust',
      'sh',
    ]);
  });
  it('finds the languages of fences, magic-move steps and snippet lines', () => {
    const text =
      '```ts {1}\nx\n```\n````md magic-move\n```js\na\n```\n````\n<<< ./a/b.py\n<<< ./c.txt#r sh {1}';
    expect([...detectLangs(text)].sort()).toEqual(['js', 'md', 'py', 'sh', 'ts']);
  });
});

describe('detect magic move', () => {
  it('needs four backticks and the words md magic-move', () => {
    expect(hasMagicMove('````md magic-move\n```js\n```\n````')).toBe(true);
    expect(hasMagicMove('```md magic-move\n```')).toBe(false);
    expect(hasMath('no math')).toBe(false);
  });
});

describe('detect twoslash', () => {
  it('needs the word twoslash on the fence line', async () => {
    const { hasTwoslash } = await import('./features.mjs');
    expect(hasTwoslash('```ts twoslash\nx\n```')).toBe(true);
    expect(hasTwoslash('```ts\nconst twoslash = 1\n```')).toBe(false);
  });
});

describe('detectFeatures with the mode switches', () => {
  const slides = [{ content: '```ts {monaco}\nx\n```\n\n```ts twoslash\ny\n```' }];
  it('counts Monaco and Twoslash when their switch is on', () => {
    expect(detectFeatures(slides)).toMatchObject({ monaco: true, twoslash: true });
  });
  it('leaves them out when the switch is off for this mode', () => {
    expect(detectFeatures(slides, { monaco: false, twoslash: false })).toMatchObject({
      monaco: false,
      twoslash: false,
    });
  });
  it('a <slide-ng-monaco> tag still needs Monaco', () => {
    const tag = [{ content: '<slide-ng-monaco packed="x"></slide-ng-monaco>' }];
    expect(detectFeatures(tag, { monaco: false }).monaco).toBe(true);
  });
});

describe('feature words in indented and tilde fences', () => {
  it('finds twoslash, magic-move and monaco in a list item and in a ~~~ fence', () => {
    expect(hasTwoslash('- step\n\n  ```ts twoslash\n  const a = 1\n  ```\n')).toBe(true);
    expect(hasTwoslash('~~~ts twoslash\nconst a = 1\n~~~')).toBe(true);
    expect(hasMagicMove('- step\n\n  ````md magic-move\n  ```ts\n  a\n  ```\n  ````\n')).toBe(true);
    expect(hasMonaco('- step\n\n  ```ts {monaco}\n  a\n  ```\n')).toBe(true);
  });
  it('does not find them in the body of another fence', () => {
    expect(hasTwoslash('````md\n```ts twoslash\na\n```\n````')).toBe(false);
    expect(hasMonaco('```md\n<<< ./a.ts {monaco}\n```')).toBe(false);
  });
});

describe('detectFeatures: one slide at a time', () => {
  it('finds the features of a slide that follows a slide with an unclosed fence', () => {
    const slides = [{ content: '```ts\nnever closed' }, { content: '```ts twoslash\nx\n```' }];
    expect(detectFeatures(slides).twoslash).toBe(true);
  });
});
