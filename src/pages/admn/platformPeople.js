/**
 * Everyone active between two days (both included), most recently active
 * first. `active` is the report's active block; byDay is { day: [userId] }.
 */
export function activePeople(active, from, to = "9999-12-31") {
  const seen = new Map();
  for (const [day, ids] of Object.entries(active.byDay)) {
    if (day < from || day > to) continue;
    for (const id of ids) {
      const s = seen.get(id) || { days: 0, last: day };
      seen.set(id, { days: s.days + 1, last: day > s.last ? day : s.last });
    }
  }
  return [...seen]
    .map(([id, s]) => ({ id, at: s.last, note: from === to ? "" : `${s.days} active day${s.days === 1 ? "" : "s"}` }))
    .sort((a, b) => b.at.localeCompare(a.at));
}
