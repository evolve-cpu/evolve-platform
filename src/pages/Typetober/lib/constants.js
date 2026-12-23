// Typetober — shared constants + date math.
// One letter unlocks per calendar day, Oct 1 (A) through Oct 26 (Z).

export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// Cycled per-letter accent, pulled straight from the evolve palette
// (tailwind.config.ts `colors.evolve-*`) rather than hex duplicated here.
export const ACCENTS = [
  "rgba(255,208,7,1)", // evolve-yellow
  "rgba(223,5,134,1)", // evolve-pink
  "rgba(163,91,251,1)", // evolve-lavender-indigo
  "rgba(194,253,92,1)", // evolve-inchworm
  "rgba(1,241,217,1)", // evolve-bright-turquoise
  "rgba(235,83,40,1)" // evolve-flame
];

export const accentFor = (i) => ACCENTS[i % ACCENTS.length];

export const CERT_TIERS = [
  { key: "bronze", need: 10, label: "Bronze", color: "#E28B4F" },
  { key: "silver", need: 18, label: "Silver", color: "#D9DDE8" },
  { key: "gold", need: 26, label: "Gold", color: "#FFD007" }
];

/**
 * Which year's Typetober this page points at. Fixed rather than "this year":
 * the 2026 edition is a past challenge now (/challenges/typetober links to its
 * gallery), and following the calendar would lock the gallery on 1 January.
 * Change it when the next edition is announced.
 */
export function getEventYear() {
  return 2026;
}

/**
 * Submissions close 1 Nov, 11:59 PM IST (= 2 Nov 00:00 IST). Originally
 * 31 Oct; extended by a day on participants' request.
 */
export function submissionsCloseAt(year = getEventYear()) {
  return new Date(Date.UTC(year, 10, 1, 18, 30));
}

/**
 * Where the challenge is right now:
 *   upcoming → before Oct 1
 *   open     → submissions open (Oct 1 – Nov 1, 11:59 PM IST)
 *   voting   → submissions closed, community-favourite voting open
 *   closed   → voting over (ends 4 Nov, 11:59 PM IST); the board is a
 *              plain gallery
 * The voting window comes from the server (typetober_vote_config); until it
 * has loaded, the time after submissions close counts as voting.
 */
export function getPhase(voteClosesAt, year = getEventYear()) {
  const now = Date.now();
  if (now < new Date(year, 9, 1).getTime()) return "upcoming";
  if (now < submissionsCloseAt(year).getTime()) return "open";
  if (voteClosesAt && now >= Date.parse(voteClosesAt)) return "closed";
  return "voting";
}

/** Calendar date (local) that letter `i` (0=A .. 25=Z) unlocks on. */
export function dateForLetter(i, year = getEventYear()) {
  return new Date(year, 9, i + 1); // month 9 = October
}

/**
 * How many letters are open for submission right now.
 * 0  → event hasn't started yet (before Oct 1)
 * 26 → from Oct 1 on, every letter is live at once (and stays open after
 *      the event so the board remains browsable)
 */
export function getCurrentDay(year = getEventYear()) {
  const start = new Date(year, 9, 1);
  return new Date() < start ? 0 : 26;
}

export function ordinalOctDate(letterIndex, year = getEventYear()) {
  return `Oct ${letterIndex + 1}`;
}

export function formatCountdown(year = getEventYear()) {
  const start = new Date(year, 9, 1);
  const diff = start.getTime() - Date.now();
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  return { days, hours };
}
