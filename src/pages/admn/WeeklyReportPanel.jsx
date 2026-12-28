import { useEffect, useState } from "react";
import { callAdminApi } from "../../supabaseAdminClient";
import { activePeople } from "./platformPeople";

// Admin platform report → Weekly (Discord): the headline numbers of the
// weekly Discord post, for the same Monday–Sunday week, next to the week
// before. Click a number to see who it counts (op "platform_report_weekly").

const dayLabel = (d) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
const rangeOf = (r) => `${dayLabel(r.range.from)} – ${dayLabel(r.range.to)}`;

// people: the report → who the number counts; left out when it isn't a list of users
const METRICS = [
  { title: "New accounts", value: (r) => r.accounts.week, people: (r) => r.accounts.people.slice(0, r.accounts.week) },
  {
    title: "Interested in portfolio review",
    value: (r) => r.portfolioReview.week,
    people: (r) => r.portfolioReview.people.slice(0, r.portfolioReview.week)
  },
  {
    title: "Interested in 1:1 mentorship",
    value: (r) => r.mentorship.week,
    people: (r) => r.mentorship.people.slice(0, r.mentorship.week)
  },
  { title: "Weekly active users", value: (r) => r.active.wau, people: (r) => activePeople(r.active, r.active.wauFrom) },
  {
    title: "Monthly active users",
    value: (r) => r.active.mau,
    people: (r) => activePeople(r.active, r.active.mauFrom),
    sub: "30 days up to the end of the week"
  },
  { title: "Avg daily active users", value: (r) => r.active.avgDaily, sub: "an average, so no list" },
  { title: "Website visits", value: (r) => r.visits.sessions, sub: "mostly signed-out visitors, so no list" }
];

function Delta({ now, before }) {
  const d = Math.round((now - before) * 10) / 10;
  if (!d) return <span style={{ color: "#888" }}>same as the week before</span>;
  return (
    <span style={{ color: d > 0 ? "#22c55e" : "#f87171" }}>
      {d > 0 ? "▲" : "▼"} {Math.abs(d)} vs the week before
    </span>
  );
}

export default function WeeklyReportPanel({ onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    callAdminApi({ op: "platform_report_weekly" }).then((res) => {
      if (!live) return;
      if (res.error) setError(res.error.message || "Couldn't load the weekly report.");
      else setData(res);
    });
    return () => {
      live = false;
    };
  }, []);

  if (error) return <p style={{ color: "#f87171" }}>{error}</p>;
  if (!data) return <p style={{ color: "#666" }}>Loading…</p>;

  const { week, prev } = data;

  const number = (m, r) => {
    const n = m.value(r);
    if (!m.people || !n) return n;
    return (
      <button
        onClick={() => onOpen({ title: `${m.title} · ${rangeOf(r)}`, people: m.people(r), users: week.exploration.users })}
        title="See who"
        className="underline decoration-dotted decoration-[#555] underline-offset-4 hover:decoration-white"
      >
        {n}
      </button>
    );
  };

  return (
    <div>
      <p className="text-sm mb-3" style={{ color: "#888" }}>
        <span className="text-white font-semibold">{rangeOf(week)}</span>, compared with {rangeOf(prev)}. Click a number to see
        the people. Someone counts as interested in the week they first opened the programme.
      </p>
      {week.warnings.length > 0 && (
        <p className="text-[12px] mb-3" style={{ color: "#a08a3a" }}>
          Some numbers are missing: {week.warnings.join(" · ")}
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {METRICS.map((m) => (
          <div key={m.title} className="rounded-xl p-4" style={{ background: "#111", border: "1px solid #222" }}>
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "#777" }}>
              {m.title}
            </div>
            <div className="flex items-baseline gap-3 mt-1">
              <span className="text-2xl font-extrabold text-white">{number(m, week)}</span>
              <span className="text-[13px]" style={{ color: "#777" }}>
                week before: <span style={{ color: "#ddd" }}>{number(m, prev)}</span>
              </span>
            </div>
            <div className="text-[12px] mt-1">
              <Delta now={m.value(week)} before={m.value(prev)} />
            </div>
            {m.sub && (
              <div className="text-[12px] mt-1" style={{ color: "#666" }}>
                {m.sub}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="text-[12px] mt-3" style={{ color: "#666" }}>
        Platform sections and % explored are under Overview: only each person's latest visit is stored, so a past week can't be
        listed exactly.
      </p>
    </div>
  );
}
