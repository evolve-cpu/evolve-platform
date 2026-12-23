import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SEO from "../../components/SEO";
import { fetchChallenges, monthAndYear } from "../../lib/challenges";
import { Arrow, RaysHero } from "./shared";
import { PastSkeleton, UpcomingSkeleton } from "./Skeletons";
import "./challenges.css";

/* /challenges — Upcoming and Past, from public.challenges (Admin → "challenges").
   ?tab=past opens the Past tab. */

const TABS = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" }
];

// Typetober's card is an alphabet instead of a picture
const TILES = [
  ["#FFD007", "#DF0586"], ["#C2FD5C", "#DF0586"], ["#01F1D9", "#161616"], ["#DF0586", "#FFD007"],
  ["#161616", "#C2FD5C"], ["#FFE470", "#7A45BB"], ["#A35BFB", "#161616"], ["#EB5328", "#161616"]
];

function LetterGrid() {
  return (
    <div className="ch-letters" aria-hidden="true">
      {"ABCDEFGHIJKLMNOPQRSTUVWXYZ&!".split("").map((ch, i) => {
        // shift every row so the same colour never sits on top of itself
        const [background, color] = TILES[(i + Math.floor(i / 7) * 3) % TILES.length];
        return (
          <span key={ch} style={{ background, color }}>
            {ch}
          </span>
        );
      })}
    </div>
  );
}

const Art = ({ src }) => <div className="ch-art">{src && <img src={src} alt="" loading="lazy" />}</div>;

function UpcomingRow({ c }) {
  const { month, year } = monthAndYear(c.starts_on);
  const live = c.status === "live";
  return (
    <li className="ch-step">
      <div className="ch-when">
        <i className="ch-dot" aria-hidden="true" />
        <p>
          <b>{month}</b> <span>{year}</span>
        </p>
      </div>
      <article className={`ch-row ${live ? "go" : "off"}`}>
        <Art src={c.cover_url} />
        <div className="ch-copy">
          {!live && <span className="ch-soon">Coming soon</span>}
          <h2>{c.title}</h2>
          <p>{c.blurb}</p>
          {live && (
            <Link to={`/challenges/${c.slug}`} className="ch-view" data-cta="web_challenges_view_upcoming">
              View challenge <Arrow />
            </Link>
          )}
        </div>
      </article>
    </li>
  );
}

function PastCard({ c }) {
  const { month, year } = monthAndYear(c.starts_on);
  return (
    <article className="ch-row ch-past go">
      {c.cover_url ? <Art src={c.cover_url} /> : c.slug === "typetober" ? <LetterGrid /> : null}
      <div className="ch-copy">
        <span className="ch-date">
          {month} {year}
        </span>
        <h2>{c.title}</h2>
        <p>{c.blurb}</p>
        <Link to={`/challenges/${c.slug}`} className="ch-view" data-cta="web_challenges_view_past">
          View challenge <Arrow />
        </Link>
      </div>
    </article>
  );
}

export default function Challenges() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "past" ? "past" : "upcoming";
  const [lists, setLists] = useState(null);
  const [failed, setFailed] = useState(false);
  const tabRefs = useRef({});

  useEffect(() => {
    let alive = true;
    fetchChallenges()
      .then((l) => alive && setLists(l))
      .catch((err) => {
        console.error("challenges load error:", err.message);
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const open = (id) => setParams(id === "past" ? { tab: "past" } : {}, { replace: true, preventScrollReset: true });

  function onKeyDown(e) {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const { id } = TABS[(next + TABS.length) % TABS.length];
    open(id);
    tabRefs.current[id]?.focus();
  }

  const note = failed ? "We couldn’t load the challenges. Please refresh the page." : null;
  const loading = !lists && !failed;

  return (
    <main className="ch-page">
      <SEO
        title="evolve challenges | Create. Compete. Win."
        description="Each problem statement builds your design and creative fundamentals. Become a designer or sharpen the skills you have, and win prizes."
        path="/challenges"
      />
      <RaysHero>
        <p className="ch-eyebrow">evolve challenges</p>
        <h1 className="ch-h1">Create. Compete. Win.</h1>
        <p className="ch-sub">
          Each problem statement builds your design and creative fundamentals. Become a designer or sharpen the skills you
          have, and win prizes.
        </p>
      </RaysHero>

      <section className="ch-list">
        <div className="ch-list-in">
          <div role="tablist" aria-label="Challenges" className="ch-tray" onKeyDown={onKeyDown}>
            {TABS.map((t) => (
              <button
                key={t.id}
                ref={(el) => (tabRefs.current[t.id] = el)}
                type="button"
                role="tab"
                id={`ch-tab-${t.id}`}
                aria-controls={`ch-panel-${t.id}`}
                aria-selected={tab === t.id}
                tabIndex={tab === t.id ? 0 : -1}
                className="ch-tab"
                data-cta={`web_challenges_tab_${t.id}`}
                onClick={() => open(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="ch-panel">
            {/* both panels stay in the page so search engines find past challenges too */}
            <div id="ch-panel-upcoming" role="tabpanel" aria-labelledby="ch-tab-upcoming" hidden={tab !== "upcoming"}>
              {loading ? (
                <UpcomingSkeleton />
              ) : note || !lists.upcoming.length ? (
                <p className="ch-note">{note || "The next challenge is on its way. Check back soon."}</p>
              ) : (
                <ol className="ch-steps">
                  {lists.upcoming.map((c) => (
                    <UpcomingRow key={c.id} c={c} />
                  ))}
                </ol>
              )}
            </div>
            <div id="ch-panel-past" role="tabpanel" aria-labelledby="ch-tab-past" hidden={tab !== "past"}>
              {loading ? (
                <PastSkeleton />
              ) : note || !lists.past.length ? (
                <p className="ch-note">{note || "No past challenges yet."}</p>
              ) : (
                <div className="ch-pasts">
                  {lists.past.map((c) => (
                    <PastCard key={c.id} c={c} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
