// Runs a cleanup when the test run ends in a signal (Ctrl-C, kill, a closed terminal), which 'exit' handlers do not see.
// The cleanups are synchronous, so they are done before the process leaves; the last one added runs first.
import { constants } from 'node:os';

const cleanups = new Set();
let listening = false;

/** Calls `cleanup` when the process is interrupted. Returns a function that takes it back. */
export function onInterrupt(cleanup) {
  cleanups.add(cleanup);
  if (!listening) {
    listening = true;
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
      process.on(signal, () => {
        for (const run of [...cleanups].reverse()) {
          try {
            run();
          } catch {
            /* the others still run */
          }
        }
        process.exit(128 + constants.signals[signal]);
      });
  }
  return () => cleanups.delete(cleanup);
}
