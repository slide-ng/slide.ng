// Loaded (`node --import`) into the long-running children of `slide-ng dev`. When the dev command is gone (`kill -9` runs no
// handlers), they end too, instead of running on with the port held. SLIDE_NG_PARENT_PID names the dev command;
// SLIDE_NG_OWN_GROUP says the child leads a process group of its own (the Angular server), which is then ended as a whole.
import { isMainThread } from 'node:worker_threads';

const parent = Number(process.env.SLIDE_NG_PARENT_PID);

if (parent && isMainThread) {
  setInterval(() => {
    if (process.ppid === parent) return;
    try {
      process.kill(process.env.SLIDE_NG_OWN_GROUP ? -process.pid : process.pid, 'SIGTERM');
    } catch {
      // already ending
    }
    setTimeout(() => process.exit(0), 3000); // a child that ignores SIGTERM
  }, 1000).unref();
}
