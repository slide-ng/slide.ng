// @vitest-environment node
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { askPassword } from './prompt.mjs';

const ask = () => {
  const input = new PassThrough();
  const output = new PassThrough();
  return { input, answer: askPassword('password: ', { input, output }) };
};

describe('askPassword', () => {
  it('answers with the typed line, trimmed', async () => {
    const { input, answer } = ask();
    input.write(' secret \n');
    await expect(answer).resolves.toBe('secret');
  });
  it('settles with null on Ctrl-C', async () => {
    const { input, answer } = ask();
    input.write('\x03');
    await expect(answer).resolves.toBeNull();
  });
  it('settles with null on Ctrl-D and when the input ends', async () => {
    const first = ask();
    first.input.write('\x04');
    await expect(first.answer).resolves.toBeNull();
    const second = ask();
    second.input.end();
    await expect(second.answer).resolves.toBeNull();
  });
});
