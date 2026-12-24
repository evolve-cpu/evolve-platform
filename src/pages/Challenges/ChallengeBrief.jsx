import { useRef, useState } from "react";
import { paragraphs, parseColors } from "../../lib/challenges";
import { RaysHero, SmartLink } from "./shared";

function ExampleHead({ prompt, className }) {
  return (
    <div className={`ch-ex-body ${className}`}>
      <span className="ch-tag">Example prompt &amp; submissions</span>
      {prompt && <h3>{prompt}</h3>}
    </div>
  );
}

/** One example: picture, colours, reason and credit. */
function Example({ ex, label }) {
  const colors = parseColors(ex.colors);
  return (
    <div className="ch-slide" role="group" aria-roledescription="slide" aria-label={label}>
      <div className="ch-frame">
        <img src={ex.image_url} alt={ex.alt || ""} />
      </div>
      <div className="ch-ex-body">
        {colors.length > 0 && (
          <div className="ch-chips">
            {colors.map((c) => (
              <span key={c} className="ch-chip">
                <i style={{ background: c }} />
                {c}
              </span>
            ))}
          </div>
        )}
        {ex.text && <p>{ex.text}</p>}
        {ex.credit && (
          <p className="ch-credit">
            {ex.credit_url ? <SmartLink to={ex.credit_url}>Credits: {ex.credit}</SmartLink> : <>Credits: {ex.credit}</>}
          </p>
        )}
      </div>
    </div>
  );
}

/** The slides sit side by side in a scroll-snap row, so phones swipe them
 *  natively; the dots scroll the same row. */
function Examples({ prompt, items }) {
  const [i, setI] = useState(0);
  const track = useRef(null);

  const onScroll = (e) => {
    const { scrollLeft, clientWidth } = e.currentTarget;
    if (clientWidth) setI(Math.min(items.length - 1, Math.max(0, Math.round(scrollLeft / clientWidth))));
  };
  const show = (k) => {
    const el = track.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: k * el.clientWidth, behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="ch-ex">
      <ExampleHead prompt={prompt} />
      <div role="group" aria-roledescription="carousel" aria-label="Submission examples">
        <div ref={track} className="ch-slides" onScroll={onScroll}>
          {items.map((ex, k) => (
            <Example key={k} ex={ex} label={`${k + 1} of ${items.length}`} />
          ))}
        </div>
        {items.length > 1 && (
          <div className="ch-cdots">
            {items.map((_, k) => (
              <button
                key={k}
                type="button"
                className={`ch-cdot${k === i ? " on" : ""}`}
                aria-label={`Show example ${k + 1}`}
                aria-current={k === i}
                data-cta="web_challenge_example_dot"
                onClick={() => show(k)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const BLOB = Array.from({ length: 73 }, (_, k) => {
  const a = (k / 72) * Math.PI * 2;
  const r = 42 + 4.5 * Math.cos(a * 8);
  return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");

function Ticker({ text }) {
  const half = (
    <div>
      {[0, 1, 2, 3, 4].map((k) => (
        <span key={k} className="ch-tk-item">
          {text}
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <polygon points={BLOB} fill="#FFD007" />
          </svg>
        </span>
      ))}
    </div>
  );
  return (
    <div className="ch-tkw">
      <svg className="ch-tk-dec" viewBox="0 0 232 46" aria-hidden="true">
        <path d="M0 46L67 0h98l-67 46z" fill="#961E5E" />
        <path d="M98 46L165 0h66l-61 46z" fill="#CF2C84" />
      </svg>
      <div className="ch-tkr" role="note" aria-label={text}>
        <div className="ch-tk" aria-hidden="true">
          {half}
          {half}
        </div>
      </div>
    </div>
  );
}

export function Closing({ title, text, button }) {
  return (
    <section className="ch-closing">
      <div className="ch-closing-bg">
        <div className="ch-closing-in">
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          {button?.label && button?.url && (
            <SmartLink to={button.url} className="ch-btn" data-cta="web_challenge_closing_button">
              {button.label}
            </SmartLink>
          )}
        </div>
      </div>
    </section>
  );
}

export default function ChallengeBrief({ c }) {
  const d = c.content;
  const examples = (d.examples || []).filter((e) => e.image_url);
  const timeline = (d.timeline || []).filter((t) => t.title);
  const steps = (d.steps || []).filter((s) => s.title);
  const faqs = (d.faqs || []).filter((f) => f.q);
  const about = paragraphs(d.about);

  return (
    <main className="ch-page">
      <RaysHero>
        <h1 className="ch-h1">{d.hero_title || c.title}</h1>
        {d.hero_subtitle && <p className="ch-sub">{d.hero_subtitle}</p>}
        {d.date_label && <span className="ch-pill">{d.date_label}</span>}
      </RaysHero>

      {(about.length > 0 || examples.length > 0) && (
        <section className="ch-sec">
          <div className={`ch-wrap ch-about${examples.length && about.length ? "" : " one"}`}>
            {about.length > 0 && (
              <div>
                <h2 className="ch-h2 pink">About the challenge</h2>
                {about.map((p) => (
                  <p key={p} className="ch-lead">
                    {p}
                  </p>
                ))}
              </div>
            )}
            {examples.length > 0 && <Examples prompt={d.example_prompt} items={examples} />}
          </div>
        </section>
      )}

      {timeline.length > 0 && (
        <section className="ch-sec ch-tight">
          <div className="ch-wrap nar">
            <h2 className="ch-h2 pink">Timeline</h2>
            <ol className="ch-tl">
              {timeline.map((t, i) => (
                <li key={i}>
                  <i className="ch-tl-dot" aria-hidden="true" />
                  <div className="ch-card">
                    {t.date && <p className="ch-card-date">{t.date}</p>}
                    <h3>{t.title}</h3>
                    {t.text && <p>{t.text}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {(steps.length > 0 || d.tip) && (
        <section className="ch-sec ch-reg">
          <div className="ch-wrap nar">
            <h2 className="ch-h2">Registration and submission</h2>
            <ol className="ch-rg">
              {steps.map((s, i) => (
                <li key={i}>
                  <span className="ch-n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div>
                    <h3>{s.title}</h3>
                    {s.text && <p>{s.text}</p>}
                  </div>
                </li>
              ))}
            </ol>
            {d.tip && (
              <p className="ch-tip">
                <b>Tip:</b> {d.tip}
              </p>
            )}
          </div>
        </section>
      )}

      {d.ticker && <Ticker text={d.ticker} />}

      {faqs.length > 0 && (
        <section className="ch-sec">
          <div className="ch-wrap nar">
            <h2 className="ch-h2">Good to know.</h2>
            <div className="ch-faqs">
              {faqs.map((f, i) => (
                <details key={i} className="ch-faq">
                  <summary data-cta="web_challenge_faq">{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {d.closing_title && (
        <Closing title={d.closing_title} text={d.closing_text} button={{ label: d.button_label, url: d.button_url }} />
      )}
    </main>
  );
}
