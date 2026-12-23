import { Link, useParams } from "react-router-dom";
import SEO from "../../components/SEO";
import { monthAndYear, useChallenges } from "../../lib/challenges";
import ChallengeBrief from "./ChallengeBrief";
import ChallengeRecap from "./ChallengeRecap";
import { RaysHero } from "./shared";
import { ChallengeSkeleton } from "./Skeletons";
import "./challenges.css";

// Typetober's hero is built in, so it can show before its row has loaded
const TYPETOBER = { slug: "typetober", title: "Typetober", blurb: "", status: "past", content: {} };

/* /challenges/:slug — the same structure for every challenge, filled in from
   Admin → "challenges". Live ones show the brief, past ones the winners. */
export default function ChallengeDetail() {
  const { slug } = useParams();
  const { rows, checked, failed } = useChallenges();

  const found = rows?.find((r) => r.slug === slug);
  const loading = !found && !checked;
  if (loading && slug !== TYPETOBER.slug) return <ChallengeSkeleton />;
  const row = loading ? TYPETOBER : found;
  const c = row && { ...row, content: row.content || {} };

  if (!c) {
    return (
      <main className="ch-page">
        <RaysHero>
          <h1 className="ch-h1">{failed ? "That didn’t load" : "Challenge not found"}</h1>
          <p className="ch-sub">
            {failed ? "Please refresh the page to try again." : "It may have moved, or it isn’t open yet."}
          </p>
          <Link to="/challenges" className="ch-view ch-center">
            See all challenges
          </Link>
        </RaysHero>
      </main>
    );
  }

  const title = c.content.hero_title || c.title;
  const seo = (
    <SEO
      title={`${title} | evolve challenges`}
      description={c.blurb || c.content.hero_subtitle || title}
      path={`/challenges/${c.slug}`}
    />
  );

  if (c.status === "past")
    return (
      <>
        {seo}
        <ChallengeRecap c={c} loading={loading} />
      </>
    );

  if (c.status === "coming_soon") {
    const { month, year } = monthAndYear(c.starts_on);
    return (
      <main className="ch-page">
        {seo}
        <RaysHero>
          <h1 className="ch-h1">{title}</h1>
          <p className="ch-sub">{c.blurb}</p>
          <span className="ch-pill">
            Coming {month} {year}
          </span>
        </RaysHero>
      </main>
    );
  }

  return (
    <>
      {seo}
      <ChallengeBrief c={c} />
    </>
  );
}
