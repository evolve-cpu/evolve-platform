import { Link, useSearchParams } from "react-router-dom";
import { monthAndYear, paragraphs, parseColors, useChallenges } from "../../lib/challenges";
import { LETTER_TILES, SmartLink } from "../../pages/Challenges/shared";
import { Icon, PageHead } from "./ui";
import "./platform.css";
import "./challenges.css";

/* The Challenges tab: /app/challenges (?tab=past) and /app/challenges/:slug.
   Same rows as the website's /challenges (public.challenges, written from
   Admin → "challenges"), in the platform's own look. */

const SUB = "Create, compete and win. Each brief builds your design and creative fundamentals.";
const whenOf = (c) => Object.values(monthAndYear(c.starts_on)).join(" ");
const longDay = (day) => new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** The cover picture; Typetober's is an alphabet instead. */
function Art({ c }) {
  if (c.cover_url) return <img src={c.cover_url} alt="" />;
  if (c.slug !== "typetober") return null;
  return (
    <div className="evc-tiles" aria-hidden="true">
      {LETTER_TILES.map(({ letter, background, color }) => (
        <span key={letter} style={{ background, color }}>
          {letter}
        </span>
      ))}
    </div>
  );
}

function List({ rows, failed }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "past" ? "past" : "upcoming";
  const items = (rows || []).filter((c) => (c.status === "past") === (tab === "past"));
  if (tab === "past") items.reverse();
  const [first, ...rest] = items;
  const opens = (c) => c.status !== "coming_soon";

  const hero = first && (
    <>
      <div className="art">
        <Art c={first} />
      </div>
      <div className="txt">
        <span className="evc-when">
          {whenOf(first)}
          {!opens(first) && <em>Coming soon</em>}
        </span>
        <h3>{first.title}</h3>
        <p>{first.blurb}</p>
        {opens(first) && (
          <span className="go">
            {tab === "past" ? "See results" : "View challenge"}
            <Icon.chev />
          </span>
        )}
      </div>
    </>
  );
  const row = (c) => (
    <>
      <div className="art">
        <Art c={c} />
      </div>
      <div className="txt">
        <span className="evc-when">
          {whenOf(c)}
          {!opens(c) && <em>Coming soon</em>}
        </span>
        <h4>{c.title}</h4>
        <p>{c.blurb}</p>
      </div>
    </>
  );
  const card = (c, className, children) =>
    opens(c) ? (
      <Link key={c.id} to={`/app/challenges/${c.slug}`} className={`${className} link`} data-cta="app_challenge_open">
        {children}
      </Link>
    ) : (
      <article key={c.id} className={className}>
        {children}
      </article>
    );

  return (
    <>
      <div className="evx-tabs" role="tablist" aria-label="Challenges">
        {[
          ["upcoming", "Upcoming"],
          ["past", "Past"]
        ].map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? "on" : ""}
            data-cta={`app_challenges_tab_${k}`}
            onClick={() => setParams(k === "past" ? { tab: "past" } : {}, { replace: true })}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="evc-feed">
        {!rows ? (
          failed ? <p className="evx-empty-note">We couldn’t load the challenges. Refresh the page to try again.</p> : <div className="evx-spin" />
        ) : !first ? (
          <p className="evx-empty-note">{tab === "past" ? "No past challenges yet." : "The next challenge is on its way. Check back soon."}</p>
        ) : (
          <>
            {card(first, "evc-hero", hero)}
            {rest.length > 0 && <div className="evc-rows">{rest.map((c) => card(c, "evc-row", row(c)))}</div>}
          </>
        )}
      </div>
    </>
  );
}

const Sec = ({ title, children }) => (
  <section className="evc-sec">
    <h3>{title}</h3>
    {children}
  </section>
);

function Brief({ d }) {
  const examples = (d.examples || []).filter((e) => e.image_url);
  const timeline = (d.timeline || []).filter((t) => t.title);
  const steps = (d.steps || []).filter((s) => s.title);
  const faqs = (d.faqs || []).filter((f) => f.q);
  const about = paragraphs(d.about);
  return (
    <>
      {about.length > 0 && (
        <Sec title="About the challenge">
          {about.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </Sec>
      )}
      {(d.example_prompt || examples.length > 0) && (
        <Sec title="Example prompt">
          {d.example_prompt && <p className="evc-prompt">{d.example_prompt}</p>}
          {examples.length > 0 && (
            <div className="evc-exs">
              {examples.map((e) => (
                <figure key={e.image_url}>
                  <img src={e.image_url} alt={e.alt || ""} loading="lazy" />
                  <figcaption>
                    <div className="chips">
                      {parseColors(e.colors).map((h) => (
                        <span key={h}>
                          <i style={{ background: h }} />
                          {h}
                        </span>
                      ))}
                    </div>
                    {e.text && <p>{e.text}</p>}
                    {e.credit && <small>Credits: {e.credit_url ? <SmartLink to={e.credit_url}>{e.credit}</SmartLink> : e.credit}</small>}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </Sec>
      )}
      {timeline.length > 0 && (
        <Sec title="Timeline">
          <ol className="evc-tl">
            {timeline.map((t, i) => (
              <li key={i}>
                {t.date && <span>{t.date}</span>}
                <b>{t.title}</b>
                {t.text && <small>{t.text}</small>}
              </li>
            ))}
          </ol>
        </Sec>
      )}
      {(steps.length > 0 || d.tip) && (
        <Sec title="Registration and submission">
          <ol className="evc-steps">
            {steps.map((s, i) => (
              <li key={i}>
                <i>{i + 1}</i>
                <span>
                  <b>{s.title}</b>
                  {s.text && <small>{s.text}</small>}
                </span>
              </li>
            ))}
          </ol>
          {d.tip && (
            <p className="evc-tip">
              <b>Tip:</b> {d.tip}
            </p>
          )}
        </Sec>
      )}
      {faqs.length > 0 && (
        <Sec title="Good to know">
          <div className="evc-faq">
            {faqs.map((f, i) => (
              <details key={i}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </Sec>
      )}
    </>
  );
}

function Recap({ d }) {
  const winners = (d.winners || []).filter((w) => w.name);
  const awards = (d.awards || []).filter((a) => a.award && a.winner);
  return (
    <>
      {d.recap_about && (
        <Sec title="What it was about">
          <p>{d.recap_about}</p>
        </Sec>
      )}
      {d.sponsors && (
        <Sec title="Sponsors">
          <p>{d.sponsors}</p>
        </Sec>
      )}
      {winners.length > 0 && (
        <Sec title="The winners">
          {d.winners_text && <p>{d.winners_text}</p>}
          <ul className="evc-win">
            {winners.map((w, i) => (
              <li key={i}>
                {w.image_1 && <img src={w.image_1} alt={`Winning work by ${w.name}`} loading="lazy" />}
                <span>{["1st", "2nd", "3rd"][i] || `${i + 1}th`}</span>
                <b>{w.name}</b>
                {w.note && <small>{w.note}</small>}
              </li>
            ))}
          </ul>
        </Sec>
      )}
      {awards.length > 0 && (
        <Sec title="Best of awards">
          <ul className="evc-aw">
            {awards.map((a, i) => (
              <li key={i}>
                <span>{a.award}</span>
                <b>{a.winner}</b>
              </li>
            ))}
          </ul>
        </Sec>
      )}
    </>
  );
}

/** The one thing to do on a challenge's page right now, if there is one. */
function Action({ c, d, past }) {
  if (past) {
    return d.gallery_url ? (
      <SmartLink to={d.gallery_url} className="evx-btn wide" data-cta="app_challenge_gallery">
        View all submissions
      </SmartLink>
    ) : null;
  }
  if (c.starts_on > todayIST()) {
    return (
      <button type="button" className="evc-off" disabled>
        {c.status === "coming_soon" ? "Coming soon" : `Challenge starts on ${longDay(c.starts_on)}`}
      </button>
    );
  }
  return d.button_label && d.button_url ? (
    <SmartLink to={d.button_url} className="evx-btn wide" data-cta="app_challenge_action">
      {d.button_label}
    </SmartLink>
  ) : null;
}

function Detail({ c, desktop }) {
  const d = c.content || {};
  const past = c.status === "past";
  const title = d.hero_title || c.title;
  // facts for the side panel, read from the brief so there's one place to edit them
  const lastDay = (d.timeline || []).find((t) => /last day/i.test(t.title || ""))?.date;
  const entry = (d.steps || []).map((s) => /₹\s?[\d,]+ per submission/i.exec(s.title || "")?.[0]).find(Boolean);
  const facts = [
    [past ? "Ran" : "Dates", d.date_label || whenOf(c)],
    ...(past ? [] : [["Entry", entry], ["Last day to submit", lastDay]])
  ].filter(([, v]) => v);
  const action = <Action c={c} d={d} past={past} />;

  const main = (
    <div className="evc-d">
      <div className="art">
        <Art c={c} />
      </div>
      <div className="head">
        <span className={`tag${past ? " past" : ""}`}>{past ? "Past challenge" : "Challenge"}</span>
        <h2>{title}</h2>
        {!past && <p>{d.hero_subtitle || c.blurb}</p>}
        <span className="date">{d.date_label || whenOf(c)}</span>
      </div>
      {past ? <Recap d={d} /> : <Brief d={d} />}
    </div>
  );

  if (!desktop) {
    return (
      <>
        {main}
        <div className="evx-cta evc-cta">{action}</div>
      </>
    );
  }
  return (
    <div className="evc-dl">
      {main}
      <aside className="evc-side">
        <h4>{title}</h4>
        <p>{past ? "This challenge has ended." : d.hero_subtitle || c.blurb}</p>
        <dl>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {action}
      </aside>
    </div>
  );
}

export default function ChallengesView({ slug, desktop = false, onBack }) {
  const { rows, checked, failed } = useChallenges();

  if (!slug) {
    return (
      <div className="evc">
        <PageHead title="Challenges" onBack={onBack} sub={SUB} />
        <List rows={rows} failed={failed} />
      </div>
    );
  }

  const c = rows?.find((r) => r.slug === slug);
  return (
    <div className="evc detail">
      <Link to={c?.status === "past" ? "/app/challenges?tab=past" : "/app/challenges"} className="evc-back">
        <Icon.back />
        Challenges
      </Link>
      {c ? (
        <Detail c={c} desktop={desktop} />
      ) : checked ? (
        <p className="evx-empty-note evc-none">{failed ? "That didn’t load. Refresh the page to try again." : "We couldn’t find that challenge. It may have moved."}</p>
      ) : (
        <div className="evx-spin" />
      )}
    </div>
  );
}
