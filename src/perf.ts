// Timing that ends up in a file on disk.
//
// "It feels heavy" is a report, not a measurement. Every screen switch, every call into
// the Rust side and the frame rate while the app sits still are written to
// <data>/AClient/perf.log, so a slow click can be traced to the thing that was slow
// instead of guessed at. It costs one small file append per screen switch, and nothing at
// all outside the packaged app.

import { invoke } from "@tauri-apps/api/core";

const enabled = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
let queued: string[] = [];
let flushTimer = 0;

function flush() {
  flushTimer = 0;
  if (!queued.length) return;
  const body = queued.splice(0).join("\n");
  try {
    void invoke("perf_note", { line: body });
  } catch {
    // The dev server has no Rust side; timing is simply not recorded there.
  }
}

export function note(name: string, ms: number, extra = "") {
  if (!enabled) return;
  queued.push(`${name}\t${ms.toFixed(1)}${extra ? "\t" + extra : ""}`);
  if (!flushTimer) flushTimer = window.setTimeout(flush, 400);
}

export function timed<T>(name: string, work: () => T): T {
  const start = performance.now();
  try {
    return work();
  } finally {
    note(name, performance.now() - start);
  }
}

export async function timedAsync<T>(name: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await work();
  } finally {
    note(name, performance.now() - start);
  }
}

/**
 * How much of the last few seconds the page spent drawing. A figure that animates at 60
 * frames a second forever shows up here as both a high rate and a long frame.
 */
export function watchFrames(label: string, seconds = 3) {
  if (!enabled) return;
  let frames = 0;
  let worst = 0;
  let last = performance.now();
  const until = last + seconds * 1000;
  const tick = (now: number) => {
    const delta = now - last;
    last = now;
    frames += 1;
    if (delta > worst) worst = delta;
    if (now < until) {
      requestAnimationFrame(tick);
    } else {
      note(`${label} frames`, frames, `in ${seconds}s, worst frame ${worst.toFixed(0)}ms`);
    }
  };
  requestAnimationFrame(tick);
}
