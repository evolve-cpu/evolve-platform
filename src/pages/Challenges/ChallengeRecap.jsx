import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Landing from "../Typetober/Landing";
import { Closing } from "./ChallengeBrief";
import { BackLink, RaysHero, SmartLink, useChallengeLink } from "./shared";
import { RecapSkeleton } from "./Skeletons";

const PLACES = ["1st", "2nd", "3rd"];
const LINK_COLORS = [
  ["#161616", "#FFD007"],
  ["#DF0586", "#fff"],
  ["#A35BFB", "#fff"]
];
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Winner({ w, place }) {
  const images = [w.image_1, w.image_2, w.image_3].filter(Boolean);
  const slides = images.length + (w.link ? 1 : 0); // the last slide links to the full series
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slides < 2 || reducedMotion()) return;
    const t = setInterval(() => setI((k) => (k + 1) % slides), 1700);
    return () => clearInterval(t);
  }, [paused, slides]);

  const [background, color] = LINK_COLORS[place % LINK_COLORS.length];
  return (
    <li className="ch-w">
      <span className="ch-place">{PLACES[place] || `${place + 1}th`}</span>
      {slides > 0 && (
        <div className="ch-w-car" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          {images.map((src, k) => (
            <img key={src} src={src} alt={`Winning work ${k + 1} by ${w.name}`} loading="lazy" className={k === i ? "on" : ""} />
          ))}
          {w.link && (
            <SmartLink
              to={w.link}
              className={`ch-w-link${i === images.length ? " on" : ""}`}
              style={{ background, color }}
              data-cta="web_challenge_winner_series"
              onFocus={() => {
                setPaused(true);
                setI(images.length);
              }}
              onBlur={() => setPaused(false)}
            >
              <span>View more on the platform</span>
              <b>See the full series →</b>
            </SmartLink>
          )}
        </div>
      )}
      <div>
        <h3>{w.name}</h3>
        {w.note && <p>{w.note}</p>}
        {/* the slides don't advance with reduced motion, so the link needs its own spot */}
        {w.link && reducedMotion() && (
          <SmartLink to={w.link} className="ch-w-more" data-cta="web_challenge_winner_series">
            See the full series →
          </SmartLink>
        )}
      </div>
    </li>
  );
}

export default function ChallengeRecap({ c, loading = false }) {
  const navigate = useNavigate();
  const resolve = useChallengeLink();
  const d = c.content;
  const winners = (d.winners || []).filter((w) => w.name);
  const awards = (d.awards || []).filter((a) => a.award && a.winner);
  const facts = [
    ["Duration", d.date_label],
    ["What it was about", d.recap_about],
    ["Sponsors", d.sponsors]
  ].filter(([, v]) => v);

  return (
    <main className="ch-page ch-dark">
      {c.slug === "typetober" ? (
        <section className="ch-tt-hero">
          <BackLink to="/challenges?tab=past" />
          <Landing phase="closed" inPage onAccept={() => navigate(resolve(d.gallery_url || "/typetober"))} />
        </section>
      ) : (
        <RaysHero>
          <h1 className="ch-h1">{d.hero_title || c.title}</h1>
          <p className="ch-sub">{c.blurb}</p>
        </RaysHero>
      )}

      {loading && <RecapSkeleton />}

      {facts.length > 0 && (
        <div className="ch-wrap ch-recap-top">
          <dl className="ch-facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {winners.length > 0 && (
        <section className="ch-rsec">
          <div className="ch-wrap">
            {d.date_label && <p className="ch-reyebrow">{d.date_label}</p>}
            <h2 className="ch-h2">The winners.</h2>
            {d.winners_text && <p className="ch-lead">{d.winners_text}</p>}
            <ul className="ch-win">
              {winners.map((w, i) => (
                <Winner key={i} w={w} place={i} />
              ))}
            </ul>
          </div>
        </section>
      )}

      {awards.length > 0 && (
        <section className="ch-rsec">
          <div className="ch-wrap">
            <p className="ch-reyebrow">Best of awards</p>
            <h2 className="ch-h2">More to celebrate.</h2>
            <ul className="ch-aw">
              {awards.map((a, i) => (
                <li key={i}>
                  <span>{a.award}</span>
                  <b>{a.winner}</b>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {d.gallery_url && (
        <div className="ch-gallery">
          <Closing
            title="See every submission."
            text={d.gallery_text}
            button={{ label: "View all submissions", url: d.gallery_url }}
          />
        </div>
      )}
    </main>
  );
}
