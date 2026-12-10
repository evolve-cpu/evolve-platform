import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabaseClient";
import { Avatar, Icon, PageHead, roleLines, withScheme, shortUrl } from "./ui";
import { fileLabel } from "./TalentPool";

/* Network: only for people approved into the talent pool. Their own card,
   then other approved designers (public.talent_pool_members(), which only
   answers approved callers) and a Jobs placeholder. */

const CHIPS = ["All", "Student", "Working", "UX", "Product", "Brand", "Motion", "Research", "Graphic"];
const COLORS = ["#FFD007", "#DF0586", "#A35BFB", "#C2FD5C"];

function personLine(p) {
  if (p.career_stage === "working") return [p.designation, p.company].filter(Boolean).join(" at ") || "Working professional";
  if (p.career_stage === "student") return ["Student", p.stream || p.school_name].filter(Boolean).join(" · ");
  return p.designation || "Designer";
}

export default function NetworkView({ user, pool, onBack }) {
  const [seg, setSeg] = useState("explore");
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState("");
  const [chipsOpen, setChipsOpen] = useState(false);
  const [chip, setChip] = useState("All");

  useEffect(() => {
    let alive = true;
    supabase.rpc("talent_pool_members").then(({ data, error }) => {
      if (error) console.warn("talent_pool_members:", error.message);
      if (alive) setPeople(data || []);
    });
    return () => {
      alive = false;
    };
  }, []);

  const query = q.trim().toLowerCase();
  const list = useMemo(
    () =>
      (people || []).filter((p) => {
        const hay = [p.name, p.designation, p.company, p.stream, p.school_name, p.design_area].filter(Boolean).join(" ").toLowerCase();
        const chipOk =
          chip === "All" ||
          (chip === "Student" && p.career_stage === "student") ||
          (chip === "Working" && p.career_stage === "working") ||
          hay.includes(chip.toLowerCase());
        return chipOk && (!query || hay.includes(query));
      }),
    [people, chip, query]
  );

  const lines = roleLines(user);
  const chipsMe = [user.design_area, user.career_stage === "working" ? user.designation : user.stream].filter(Boolean);

  return (
    <div>
      <PageHead title="Network" onBack={onBack} />

      <div className="evx-net-me">
        <div className="cover" />
        <span className="listed">
          <i /> In the talent pool
        </span>
        <Avatar user={user} />
        <div className="evx-net-body">
          <h3>{user.name || "evolve designer"}</h3>
          <p>{lines.join(" · ") || "Designer"}</p>
          {chipsMe.length > 0 && (
            <div className="evx-chips-me">
              {chipsMe.map((c) => (
                <i key={c}>{c}</i>
              ))}
            </div>
          )}
          <div className="evx-net-links">
            {["portfolio", "resume"].map((k) =>
              pool.sources[k] ? (
                <a key={k} className="evx-net-link" href={withScheme(pool.sources[k])} target="_blank" rel="noopener noreferrer">
                  <span className="ico">{k === "portfolio" ? <Icon.portfolio /> : <Icon.resume />}</span>
                  <span className="lt">
                    <b>{k === "portfolio" ? "Portfolio" : "Resume"}</b>
                    <small>{fileLabel(pool.sources[k])}</small>
                  </span>
                  <Icon.arrow />
                </a>
              ) : null
            )}
          </div>
        </div>
      </div>

      <div className="evx-seg" role="tablist" aria-label="Network sections">
        {[["explore", "Explore"], ["jobs", "Jobs for me"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={seg === k} className={seg === k ? "on" : ""} onClick={() => setSeg(k)}>
            {l}
          </button>
        ))}
      </div>

      {seg === "explore" ? (
        <>
          <div className="evx-net-tools">
            <label className="evx-net-search">
              <Icon.search />
              <input type="search" placeholder="Search designers" aria-label="Search designers" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            </label>
            <button
              type="button"
              className={`evx-net-filter${chipsOpen ? " on" : ""}`}
              aria-expanded={chipsOpen}
              aria-label="Filter designers"
              onClick={() => setChipsOpen((v) => !v)}
            >
              <Icon.filter />
            </button>
          </div>
          {chipsOpen && (
            <div className="evx-chips">
              {CHIPS.map((c) => (
                <button key={c} type="button" aria-pressed={chip === c} className={chip === c ? "on" : ""} onClick={() => setChip(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <div className="evx-people">
            {people === null ? (
              <div className="evx-spin" />
            ) : list.length === 0 ? (
              <p className="evx-none">{people.length ? "No designers match that yet." : "You’re one of the first in the pool. More designers are on the way."}</p>
            ) : (
              list.map((p, i) => {
                // their portfolio is the useful thing to open
                const Row = p.portfolio ? "a" : "div";
                return (
                  <Row
                    key={p.id}
                    className="evx-person"
                    style={{ "--i": Math.min(i, 10) }}
                    {...(p.portfolio ? { href: withScheme(p.portfolio), target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    <Avatar user={p} style={p.avatar_url ? undefined : { background: COLORS[i % 4] }} />
                    <span style={{ minWidth: 0 }}>
                      <b>{p.name || "evolve designer"}</b>
                      <small>{personLine(p)}</small>
                      {p.design_area && <small>{p.design_area}</small>}
                      {p.portfolio && <small style={{ color: "#FFD007" }}>{fileLabel(p.portfolio) || shortUrl(p.portfolio)}</small>}
                    </span>
                  </Row>
                );
              })
            )}
          </div>
        </>
      ) : (
        <div className="evx-net-empty">
          <span className="ico">
            <Icon.briefcase />
          </span>
          <h3>Jobs for you are on the way</h3>
          <p>We’re talking to hiring teams and will add roles that fit your profile here.</p>
        </div>
      )}
    </div>
  );
}
