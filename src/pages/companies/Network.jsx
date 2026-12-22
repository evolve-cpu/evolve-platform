import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCo } from "./CompanyApp";
import { colorFor, designerRole, designerWhere, withScheme } from "./lib";
import { I, Pic, Spinner } from "./ui";
import { IntroSheet } from "./Sheets";

const INTRO_LABEL = {
  on_hold: "Intro requested · waiting on verification",
  new: "Intro requested",
  passed_on: "Intro passed on",
  accepted: "Intro accepted",
  declined: "Not available right now"
};

function Row({ d }) {
  const { shortlist, toggleShort, intros } = useCo();
  const navigate = useNavigate();
  const open = () => navigate(`/companies/app/network/${d.id}`);
  const on = shortlist.includes(d.id);
  const intro = intros.find((r) => r.designer_id === d.id);
  const line2 = (d.skills?.length ? d.skills : [d.design_area].filter(Boolean)).slice(0, 2).join(" · ");
  return (
    <div className="row" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === "Enter" && open()}>
      <span className="av" style={{ background: colorFor(d.id) }}>
        <Pic src={d.avatar_url} text={d.name} />
      </span>
      <span className="t">
        <b>{d.name}</b>
        <small>{[designerRole(d), designerWhere(d)].filter(Boolean).join(" · ")}</small>
        {intro ? <small className="req">{INTRO_LABEL[intro.status]}</small> : line2 && <small>{line2}</small>}
      </span>
      <button
        type="button"
        className={`heart${on ? " on" : ""}`}
        aria-label={`${on ? "Remove" : "Shortlist"} ${d.name}`}
        aria-pressed={on}
        onClick={(e) => {
          e.stopPropagation();
          toggleShort(d.id);
        }}
      >
        {I.heart}
      </button>
    </div>
  );
}

export default function Network() {
  const { talent, talentErr, shortlist, avatar } = useCo();
  const [tab, setTab] = useState("discover");
  const [q, setQ] = useState("");
  const [area, setArea] = useState("All");
  const [filters, setFilters] = useState(false);

  const areas = useMemo(() => ["All", ...new Set((talent || []).map((d) => d.design_area).filter(Boolean))], [talent]);
  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (talent || []).filter(
      (d) =>
        (area === "All" || d.design_area === area) &&
        (!query ||
          [d.name, d.designation, d.design_area, d.headline, d.location, d.school_name, d.company, ...(d.skills || [])]
            .join(" ")
            .toLowerCase()
            .includes(query))
    );
  }, [talent, q, area]);
  const short = (talent || []).filter((d) => shortlist.includes(d.id));

  return (
    <div>
      <div className="tb">
        <h2>Network</h2>
        {avatar}
      </div>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "discover"} onClick={() => setTab("discover")}>
          Discover
        </button>
        <button type="button" role="tab" aria-selected={tab === "short"} onClick={() => setTab("short")}>
          Shortlisted{shortlist.length ? ` (${shortlist.length})` : ""}
        </button>
      </div>

      {talent === null ? (
        <div className="empty">
          <Spinner />
        </div>
      ) : tab === "discover" ? (
        <>
          <div className="tools">
            <label className="search">
              {I.search}
              <input type="search" placeholder="Search designers" aria-label="Search designers" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <button type="button" className="fbtn" aria-expanded={filters} aria-label="Filter by design area" onClick={() => setFilters((f) => !f)}>
              {I.filter}
            </button>
          </div>
          {filters && (
            <div className="pills">
              {areas.map((a) => (
                <button key={a} type="button" className="pill" aria-pressed={area === a} onClick={() => setArea(a)}>
                  {a}
                </button>
              ))}
            </div>
          )}
          {list.length ? (
            list.map((d) => <Row key={d.id} d={d} />)
          ) : (
            <div className="empty">
              <h3>{talent.length ? "No designers found" : "The talent pool is filling up"}</h3>
              <p>
                {talentErr
                  ? talentErr
                  : talent.length
                    ? "Try a different search or design area."
                    : "Designers join every week once evolve has reviewed their portfolio. Check back soon."}
              </p>
            </div>
          )}
        </>
      ) : short.length ? (
        short.map((d) => <Row key={d.id} d={d} />)
      ) : (
        <div className="empty">
          <h3>Nobody shortlisted yet</h3>
          <p>Tap the heart on a designer in Discover to keep them here.</p>
        </div>
      )}
    </div>
  );
}

export function DesignerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { talent, shortlist, toggleShort, intros } = useCo();
  const [intro, setIntro] = useState(false);
  const close = () => navigate("/companies/app/network");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !intro && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [intro]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const d = talent?.find((x) => x.id === id);
  const missing = !!talent && !d;
  useEffect(() => {
    if (missing) close();
  }, [missing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;

  const on = shortlist.includes(d.id);
  const req = intros.find((r) => r.designer_id === d.id);
  const c = colorFor(d.id);
  const stage =
    d.career_stage === "student"
      ? ["Student", d.standard, d.stream].filter(Boolean).join(" · ")
      : d.career_stage === "working"
        ? ["Working", d.company].filter(Boolean).join(" at ")
        : "";

  return (
    <div className="dview" role="dialog" aria-modal="true" aria-label="Designer profile">
      <div className="dtop">
        <div className="dinner">
          <button type="button" className="back" onClick={close} aria-label="Back">
            {I.back}
          </button>
        </div>
      </div>
      <div className="dbody">
        <div className="dinner">
          <div className="dcardbig" style={{ background: `linear-gradient(165deg, ${c} 0%, ${c} 55%, #2a1a44 170%)` }}>
            {d.avatar_url ? (
              <span className="ph">
                <img src={d.avatar_url} alt="" />
              </span>
            ) : (
              <span className="ini">{(d.name || "?").trim()[0].toUpperCase()}</span>
            )}
            <h2>{d.name}</h2>
            <p>{[designerRole(d), designerWhere(d)].filter(Boolean).join(" · ")}</p>
          </div>

          {d.headline && (
            <section className="block" style={{ marginTop: 0 }}>
              <h4>About</h4>
              <p className="prose">{d.headline}</p>
            </section>
          )}
          {(d.skills?.length > 0 || d.design_area) && (
            <section className="block">
              <h4>Skills</h4>
              <div className="tagrow">
                {(d.skills?.length ? d.skills : [d.design_area]).map((s) => (
                  <span key={s} className="tag">
                    {s}
                  </span>
                ))}
              </div>
            </section>
          )}
          {stage && (
            <section className="block">
              <h4>Right now</h4>
              <div className="tagrow">
                <span className="tag g">{stage}</span>
              </div>
            </section>
          )}
          {d.published && (
            <section className="block">
              <h4>Portfolio</h4>
              {d.username && (
                <a className="linkcard" href={`/p/${d.username}`} target="_blank" rel="noreferrer">
                  {I.file}
                  <span>
                    <b>Full profile</b>
                    <small>evolvedesign.academy/p/{d.username}</small>
                  </span>
                  {I.ext}
                </a>
              )}
              {d.portfolio && (
                <a className="linkcard" href={withScheme(d.portfolio)} target="_blank" rel="noreferrer">
                  {I.ext}
                  <span>
                    <b>Portfolio</b>
                    <small>{d.portfolio.replace(/^https?:\/\//, "")}</small>
                  </span>
                  {I.chev}
                </a>
              )}
            </section>
          )}
          <p className="fine">Published by the designer. Contact details stay private until they accept your intro.</p>
        </div>
      </div>
      <div className="dfoot">
        <div className="dinner">
          <button type="button" className={`sq heart${on ? " on" : ""}`} aria-label={on ? "Remove from shortlist" : "Shortlist"} aria-pressed={on} onClick={() => toggleShort(d.id)}>
            {I.heart}
          </button>
          <button type="button" className="btn-primary" disabled={!!req} onClick={() => setIntro(true)}>
            {req ? INTRO_LABEL[req.status] : "Request intro"}
          </button>
        </div>
      </div>
      <IntroSheet designer={intro ? d : null} onClose={() => setIntro(false)} />
    </div>
  );
}
