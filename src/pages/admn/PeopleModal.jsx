import { useEffect, useMemo, useState } from "react";
import { downloadCSV } from "./csv";

// The people behind one number in the platform report. Click a name for
// their journey.
//   list     { title, people: [{ id, at, note }], users: [{ id, name, email, username }] }
//   covered  the journey panel is open on top, so Escape belongs to it

// `at` is a timestamp, or just a day (active users)
const when = (at) =>
  !at
    ? "–"
    : at.length === 10
      ? new Date(`${at}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })
      : new Date(at).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        });

export default function PeopleModal({ list, label, onClose, onOpenUser, covered }) {
  const [search, setSearch] = useState("");

  useEffect(() => setSearch(""), [list]);

  useEffect(() => {
    if (!list || covered) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list, covered, onClose]);

  const rows = useMemo(() => {
    if (!list) return [];
    const byId = new Map(list.users.map((u) => [u.id, u]));
    return list.people.map((p) => ({ ...byId.get(p.id), ...p }));
  }, [list]);

  if (!list) return null;

  const q = search.trim().toLowerCase();
  const shown = q ? rows.filter((r) => [r.name, r.email, r.username].some((s) => s?.toLowerCase().includes(q))) : rows;

  const exportCsv = () =>
    downloadCSV(
      `${list.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
      shown.map((r) => ({
        name: r.name || "",
        email: r.email || "",
        username: r.username || "",
        details: r.note ? label(r.note) : "",
        when: when(r.at)
      }))
    );

  return (
    <div className="fixed inset-0 z-50 flex justify-end" style={{ background: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <div
        role="dialog"
        aria-label={list.title}
        className="h-full w-full max-w-2xl overflow-y-auto p-5"
        style={{ background: "#0a0a0a", borderLeft: "1px solid #222" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-white">{list.title}</h3>
            <p className="text-[13px]" style={{ color: "#888" }}>
              {rows.length} {rows.length === 1 ? "person" : "people"} · click a name to see their journey
            </p>
          </div>
          <button onClick={onClose} className="px-3 py-1.5 rounded-lg text-sm" style={{ background: "#1a1a1a", color: "#ddd" }}>
            Close
          </button>
        </div>

        <div className="flex gap-2 mb-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email"
            className="px-3 py-2 rounded-lg text-sm flex-1 min-w-0"
            style={{ background: "#111", border: "1px solid #333", color: "#ddd" }}
          />
          <button
            onClick={exportCsv}
            disabled={!shown.length}
            className="px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap"
            style={{ background: "#FFD007", color: "#000" }}
          >
            Download CSV
          </button>
        </div>

        {shown.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 py-2.5" style={{ borderTop: "1px solid #1d1d1d" }}>
            <div className="min-w-0">
              <button
                onClick={() => onOpenUser(r.id)}
                className="block max-w-full truncate text-left text-sm text-white underline decoration-[#444] hover:decoration-white"
              >
                {r.name || r.username || r.email || r.id.slice(0, 8)}
              </button>
              <div className="text-[12px] truncate" style={{ color: "#888" }}>
                {r.email || "–"}
              </div>
            </div>
            <div className="text-right text-[12px] shrink-0" style={{ color: "#888" }}>
              {r.note && <div style={{ color: "#ddd" }}>{label(r.note)}</div>}
              {when(r.at)}
            </div>
          </div>
        ))}
        {!shown.length && (
          <p className="text-sm" style={{ color: "#555" }}>
            No one found.
          </p>
        )}
      </div>
    </div>
  );
}
