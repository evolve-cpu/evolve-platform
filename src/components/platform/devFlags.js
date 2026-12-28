import { useSyncExternalStore } from "react";

/* Test switches for flows that normally depend on a backend decision
   (talent pool approved / rejected, AI profile on, first Earn visit …).
   Only on localhost: they change what this browser shows, never the
   database. Kept in sessionStorage so a reload keeps the test going. */

export const DEV_TOOLS =
  typeof window !== "undefined" &&
  (import.meta.env.DEV || ["localhost", "127.0.0.1"].includes(window.location.hostname));

const KEY = "evolve_dev_flags";
const listeners = new Set();
let flags = {};
try {
  flags = (DEV_TOOLS && JSON.parse(sessionStorage.getItem(KEY) || "{}")) || {};
} catch {
  flags = {};
}

export function setDevFlag(k, v) {
  if (!DEV_TOOLS) return;
  flags = { ...flags, [k]: v };
  if (v === null || v === undefined) delete flags[k];
  try {
    sessionStorage.setItem(KEY, JSON.stringify(flags));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function resetDevFlags() {
  flags = {};
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => flags;
const empty = {};

/** { pool, ai, earn, earnPost, bank, welcome, tour } — every key optional */
export function useDevFlags() {
  const f = useSyncExternalStore(subscribe, snapshot, snapshot);
  return DEV_TOOLS ? f : empty;
}
