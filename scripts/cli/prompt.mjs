// A line of text typed on the terminal without being shown (for a password). Only called when stdin is a terminal.
// Resolves with null when the prompt is closed without an answer (Ctrl-C, Ctrl-D).
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/**
 * @param {string} question
 * @param {{ input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream }} [streams]
 */
export function askPassword(question, { input = process.stdin, output = process.stdout } = {}) {
  return new Promise((done) => {
    let muted = false;
    let answered = false;
    const out = new Writable({
      write(chunk, _enc, next) {
        if (!muted) output.write(chunk);
        next();
      },
    });
    const rl = createInterface({ input, output: out, terminal: true });
    rl.once('close', () => {
      if (answered) return;
      output.write('\n');
      done(null);
    });
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      output.write('\n');
      done(answer.trim());
    });
    muted = true; // the question is already out; what is typed from now on is not echoed
  });
}
