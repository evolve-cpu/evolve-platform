import { useSyncExternalStore } from "react";

/* evolve for companies: test switches for flows that depend on data or an
   admin decision (verification, an empty talent pool, no events yet …).
   Only on localhost: they change what this browser shows, never the
   database. Kept in sessionStorage so a reload keeps the test going.
   Same idea as src/components/platform/devFlags.js, its own storage key. */

export const DEV_TOOLS =
  typeof window !== "undefined" &&
  (import.meta.env.DEV || ["localhost", "127.0.0.1"].includes(window.location.hostname));

const KEY = "evolve_company_dev_flags";
const listeners = new Set();
let flags = {};
try {
  flags = (DEV_TOOLS && JSON.parse(sessionStorage.getItem(KEY) || "{}")) || {};
} catch {
  flags = {};
}

function persist() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(flags));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function setCoFlag(k, v) {
  if (!DEV_TOOLS) return;
  flags = { ...flags, [k]: v };
  if (v === null || v === undefined) delete flags[k];
  persist();
}

export function resetCoFlags() {
  flags = {};
  persist();
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => flags;
const empty = {};

/**
 * { ver, net, ev, slots, about, intro, setup } — every key optional
 *   ver    none | booked | verified        company verification
 *   net    sample | empty                  Network list
 *   ev     sample | empty                  Events + Community
 *   slots  sample | none                   verification call times
 *   about  drafting | ai | empty           the About card
 *   intro  on_hold | new | passed_on | accepted | declined   every intro request
 *   setup  true                            replay the 2-step setup
 */
export function useCoFlags() {
  const f = useSyncExternalStore(subscribe, snapshot, snapshot);
  return DEV_TOOLS ? f : empty;
}
export const coFlags = () => (DEV_TOOLS ? flags : empty);
