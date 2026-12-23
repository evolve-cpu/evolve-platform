import { RaysHero } from "./shared";

/* Shown while a challenge loads: the page's own shapes, shimmering, so
   nothing jumps when the real content arrives. */

const Bar = ({ w, h, className = "" }) => (
  <span className={`ch-sk ${className}`} style={{ width: w, height: h }} />
);

function Loading({ children, ...rest }) {
  return (
    <div role="status" {...rest}>
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

const CopyBars = () => (
  <div className="ch-copy">
    <Bar w="55%" h={40} />
    <Bar w="90%" h={18} />
    <Bar w="70%" h={18} />
    <Bar w={180} h={48} className="ch-sk-btn" />
  </div>
);

export function UpcomingSkeleton() {
  return (
    <Loading className="ch-steps">
      {[0, 1, 2].map((k) => (
        <div key={k} className="ch-step" aria-hidden="true">
          <div className="ch-when">
            <i className="ch-dot" />
            <div>
              <Bar w={64} h={28} />
              <Bar w={48} h={16} className="ch-sk-gap" />
            </div>
          </div>
          <div className="ch-row">
            <div className="ch-art ch-sk-art" />
            <CopyBars />
          </div>
        </div>
      ))}
    </Loading>
  );
}

export function PastSkeleton() {
  return (
    <Loading>
      <div className="ch-row ch-past" aria-hidden="true">
        <div className="ch-art ch-sk-art" />
        <CopyBars />
      </div>
    </Loading>
  );
}

export function ChallengeSkeleton() {
  return (
    <main className="ch-page">
      <RaysHero>
        <Loading className="ch-sk-hero">
          <Bar w="min(720px, 88%)" h="clamp(52px, 7vw, 96px)" />
          <Bar w="min(460px, 70%)" h={28} />
          <Bar w={210} h={44} className="ch-sk-pill" />
        </Loading>
      </RaysHero>
      <section className="ch-sec" aria-hidden="true">
        <div className="ch-wrap ch-about">
          <div className="ch-sk-lines">
            <Bar w="75%" h={52} />
            <Bar w="100%" h={18} />
            <Bar w="94%" h={18} />
            <Bar w="60%" h={18} />
          </div>
          <div className="ch-ex">
            <div className="ch-ex-body">
              <Bar w="50%" h={14} />
              <Bar w="80%" h={28} />
            </div>
            <div className="ch-frame ch-sk-art ch-sk-frame" />
            <div className="ch-ex-body">
              <Bar w="90%" h={18} />
              <Bar w="65%" h={18} />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export function RecapSkeleton() {
  return (
    <Loading className="ch-wrap ch-recap-top">
      <div aria-hidden="true">
        <Bar w="100%" h={140} className="ch-sk-pill-card" />
        <div className="ch-sk-lines ch-rsec">
          <Bar w="min(420px, 80%)" h={56} />
        </div>
        <div className="ch-win">
          {[0, 1, 2].map((k) => (
            <div key={k} className="ch-sk-w">
              <Bar w={56} h={32} className="ch-sk-pill" />
              <Bar w="100%" h="auto" className="ch-sk-square" />
              <Bar w="70%" h={34} />
            </div>
          ))}
        </div>
      </div>
    </Loading>
  );
}
