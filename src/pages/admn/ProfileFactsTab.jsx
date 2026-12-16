import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabaseClient";
import { supabaseAdmin } from "../../supabaseAdminClient";
import { ViewModal } from "./AIProfilesTab";

/* ── Profile Facts ─────────────────────────────────────────────────────────
   "Facts first" track for Evolve's profile intelligence. For a hand-picked
   cohort (users with a solid resume + readable portfolio), the
   extract-profile-facts edge function pulls plain facts — each with source,
   exact evidence and how the AI decided. The team ticks ✓ / ✗ (+ the right
   value). Saved instantly to profile_fact_checks. Accuracy per field and per
   portfolio type shows where the AI (or the scraper) falls short.
   Tables: supabase/migrations/profile_facts.sql ── */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const Y = "#FFD007";
const GR = "#22c55e";
const RED = "#f87171";
const P = "#DF0586";
const BLUE = "#60a5fa";
const MUTED = "#666";

// Draft rule — the team confirms/edits these numbers (Step 3 of the plan).
// Effective years = full-time + ½ × (internship + freelance).
const LEVEL_RULE = { intermediateFrom: 2, experiencedFrom: 5, partTimeWeight: 0.5 };

const STATUS = {
  stated: { label: "stated", color: GR },
  calculated: { label: "calculated", color: BLUE },
  inferred: { label: "inferred", color: Y },
  not_found: { label: "not found", color: "#555" },
  rule: { label: "evolve rule", color: P },
  listed: { label: "listed", color: GR }
};

const LISTS = {
  work: { label: "Work", fmt: (w) => [`${w.title || "?"} — ${w.organisation || "?"} (${(w.kind || "").replace("_", " ")})`, `${w.start || "?"} → ${w.end || "?"}${w.summary ? ` · ${w.summary}` : ""}`] },
  education: { label: "Education", fmt: (e) => [`${e.qualification || "?"}${e.field ? `, ${e.field}` : ""}`, `${e.institution || "?"} · ${e.start || "?"} → ${e.end || "?"}`] },
  certifications: { label: "Certifications", fmt: (c) => [c.name || "?", [c.issuer, c.year].filter(Boolean).join(" · ")] },
  clients: { label: "Clients", fmt: (c) => [`${c.name || "?"} (${(c.relationship || "unclear").replace("_", " ")})`, c.project || "", c.url] },
  projects: { label: "Projects", fmt: (p) => [`${p.name || "?"} (${(p.relationship || "unclear").replace("_", " ")})`, p.project || "", p.url] },
  testimonials: { label: "Testimonials", fmt: (t) => [`“${t.quote || ""}”`, [t.author, t.author_role].filter(Boolean).join(", ")] },
  social_links: { label: "Social links", fmt: (s) => [s.platform || "link", "", s.url] },
  books: { label: "Books they've read", fmt: (b) => [b.title || "?", b.author || ""] },
  articles: { label: "Articles they've written", fmt: (a) => [a.title || "?", a.publication || "", a.url] },
  tools: { label: "Tools", fmt: (t) => [t.name || "?", t.category || ""] }
};

const SECTIONS = [
  { title: "Basics", keys: [["name", "Name"], ["email", "Email"], ["photo", "Photo / avatar"], ["personal_statement", "Personal statement"], ["age", "Age"], ["dob", "Date of birth"], ["gender", "Gender"], ["location", "Location"]] },
  { title: "Work & education", keys: [["work"], ["education"], ["certifications"], ["experience", "No. of years in the industry"], ["level", "Beginner / intermediate / experienced"]] },
  { title: "Projects", keys: [["projects"]] },
  { title: "Clients & proof", keys: [["clients"], ["testimonials"], ["team_work", "Worked in a team?"]] },
  { title: "Writing & reading", keys: [["articles"], ["books"]] },
  { title: "Field, sector & tools", keys: [["design_field", "Design field"], ["sector", "Sector"], ["tools"]] },
  { title: "Social", keys: [["social_links"]] }
];

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const round1 = (x) => Math.round(x * 10) / 10;

function levelByRule(exp) {
  const ft = num(exp?.full_time_years);
  const pt = num(exp?.internship_years) + num(exp?.freelance_years);
  const eff = round1(ft + LEVEL_RULE.partTimeWeight * pt);
  const level = eff >= LEVEL_RULE.experiencedFrom ? "Experienced" : eff >= LEVEL_RULE.intermediateFrom ? "Intermediate" : "Beginner";
  return { level, eff, ft, pt };
}

/* one flat list of checkable rows for a facts object — used for rendering,
   progress counts and accuracy */
/* Shows just the face when the AI found it inside a bigger image (a banner or
   a page screenshot). box = [ymin, xmin, ymax, xmax] on a 0–1000 scale. */
function PhotoCrop({ src, box }) {
  const [size, setSize] = useState(null);
  const valid = Array.isArray(box) && box.length === 4 && box.every((n) => Number.isFinite(n)) && box[2] > box[0] && box[3] > box[1];
  const isWhole = !valid || (box[0] <= 5 && box[1] <= 5 && box[2] >= 995 && box[3] >= 995);
  if (isWhole) return <img src={src} alt="photo found by the AI" className="w-20 h-20 rounded-lg object-cover" style={{ border: "1px solid #333" }} />;
  const [y0, x0, y1, x1] = box.map((n) => Math.min(1000, Math.max(0, n)) / 1000);
  const W = 96; // shown width of the crop, px
  let style = { width: W, height: W };
  let imgStyle = { position: "absolute", maxWidth: "none", visibility: "hidden" };
  if (size) {
    const cropW = (x1 - x0) * size.w;
    const cropH = (y1 - y0) * size.h;
    const k = W / cropW;
    style = { width: W, height: Math.min(160, cropH * k) };
    imgStyle = { position: "absolute", maxWidth: "none", width: size.w * k, height: size.h * k, left: -x0 * size.w * k, top: -y0 * size.h * k };
  }
  return (
    <div className="rounded-lg overflow-hidden relative" style={{ ...style, border: "1px solid #333" }} title="cut out of the larger image — click to open the full image">
      <img src={src} alt="photo found by the AI" style={imgStyle} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
    </div>
  );
}

function buildRows(facts) {
  const sections = [];
  for (const s of SECTIONS) {
    const rows = [];
    for (const [key, labelOverride] of s.keys) {
      if (key === "projects" && !facts?.projects) continue; // extracted before projects existed
      if (LISTS[key]) {
        const cfg = LISTS[key];
        const arr = Array.isArray(facts?.[key]) ? facts[key] : [];
        let headerExtra = `${arr.length} found`;
        if (key === "clients") {
          const real = arr.filter((c) => ["client", "employer"].includes(c.relationship)).length;
          headerExtra = `${arr.length} named · ${real} real clients/employers`;
        }
        rows.push({ header: true, key, label: labelOverride || cfg.label, extra: headerExtra });
        if (!arr.length) {
          rows.push({ path: key, key, label: "—", value: "None found", status: "not_found", empty: true });
        }
        arr.forEach((item, i) => {
          const [main, sub, url] = cfg.fmt(item);
          rows.push({ path: `${key}[${i}]`, key, label: `${cfg.label.replace(/s$/, "")} ${i + 1}`, value: main, sub, url, source: item.source, evidence: item.evidence, status: "listed" });
        });
        rows.push({ addMissing: true, key, label: cfg.label });
      } else if (key === "experience") {
        const e = facts?.experience || {};
        rows.push({
          path: "experience",
          key,
          label: labelOverride,
          value: `${round1(num(e.full_time_years))} yrs full-time · ${round1(num(e.internship_years))} yrs internship · ${round1(num(e.freelance_years))} yrs freelance`,
          source: e.source,
          evidence: e.evidence,
          reasoning: e.reasoning,
          status: "calculated"
        });
      } else if (key === "level") {
        const r = levelByRule(facts?.experience);
        const ai = facts?.ai_level || {};
        rows.push({
          path: "level",
          key,
          label: labelOverride,
          value: r.level,
          reasoning: `Effective years = ${r.ft} full-time + ${LEVEL_RULE.partTimeWeight} × ${round1(r.pt)} internship/freelance = ${r.eff}. Draft rule: under ${LEVEL_RULE.intermediateFrom} = Beginner, ${LEVEL_RULE.intermediateFrom}–${LEVEL_RULE.experiencedFrom} = Intermediate, ${LEVEL_RULE.experiencedFrom}+ = Experienced.${ai.value ? ` AI's own read: ${ai.value} — ${ai.reasoning || ""}` : ""}`,
          status: "rule"
        });
      } else {
        const f = facts?.[key] || {};
        rows.push({ path: key, key, label: labelOverride, value: f.value || "", source: f.source, evidence: f.evidence, reasoning: f.reasoning, status: f.status || "not_found", crop: key === "photo" ? facts?.photo_crop?.box : undefined });
      }
    }
    if (rows.length) sections.push({ title: s.title, rows });
  }
  return sections;
}
const checkableCount = (facts) => buildRows(facts).flatMap((s) => s.rows).filter((r) => r.path).length;

function portfolioType(p) {
  const link = (p?.portfolio_link || "").toLowerCase();
  if (!link) return p?.portfolio_file_url ? "PDF upload" : "none";
  if (/framer\.(website|ai|app|site)|framer\.com/.test(link)) return "Framer";
  if (link.includes("behance.net")) return "Behance";
  if (link.includes("figma.com")) return "Figma";
  if (link.includes("dribbble.com")) return "Dribbble";
  if (link.includes("notion.")) return "Notion";
  if (link.includes("drive.google") || link.includes("docs.google")) return "Google Drive";
  if (/\.pdf(\?|$)/.test(link)) return "PDF link";
  if (/wixsite|webflow\.io|squarespace|carrd\.co|cargo\.site|super\.site|readymag/.test(link)) return "Site builder";
  return "Custom website";
}

const fmtDate = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
// same maths as the cohort accuracy box: ✓ / (✓ + ✗ wrong + missed) for one facts run
function runAccuracy(checks, factsId) {
  const mine = (checks || []).filter((c) => c.facts_id === factsId);
  const correct = mine.filter((c) => c.verdict === "correct").length;
  const wrong = mine.filter((c) => c.verdict === "wrong").length;
  return { correct, wrong, missing: mine.length - correct - wrong, total: mine.length };
}
const accColor = (a) => (!a.total ? "#555" : a.correct / a.total >= 0.8 ? GR : a.correct / a.total >= 0.5 ? Y : RED);
function AccuracyCell({ acc }) {
  if (!acc.total) return <span style={{ color: "#555" }}>—</span>;
  return (
    <span title={`${acc.correct} ✓ · ${acc.wrong} ✗ wrong · ${acc.missing} missed`}>
      <b style={{ color: accColor(acc) }}>{pct(acc.correct, acc.total)}</b>
      <span className="ml-1 text-[10px]" style={{ color: "#555" }}>
        {acc.correct}✓ {acc.wrong}✗ {acc.missing}+
      </span>
    </span>
  );
}
const box = { background: "#0d0d0d", border: "1px solid #1e1e1e" };
const inputStyle = { background: "#111", border: "1px solid #2a2a2a", color: "#fff" };
const btn = (color, active) => ({
  background: active ? `${color}22` : "#141414",
  border: `1px solid ${active ? color : "#2a2a2a"}`,
  color: active ? color : "#777"
});

// re-runs the scraper (same call the AI Profiles tab makes) — refreshes
// profiles.extracted_profile only; the live ai_profile is not touched
async function callScrape(user_id) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/extract-profile-data`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ user_id })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`re-scrape failed: ${json?.error || res.status}`);
}

async function callFacts(user_id) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/extract-profile-facts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ user_id })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error([json.error, ...(json.details || [])].filter(Boolean).join(" — ") || `failed (${res.status})`);
  return json.row;
}

// builds the live AI profile (infographic report) from their scraped
// resume/portfolio + the checked facts
async function callAnalyze(user_id) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/analyze-profile-data`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ user_id })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`AI profile failed: ${[json.error, ...(json.details || [])].filter(Boolean).join(" — ") || res.status}`);
  return json.ai_profile;
}

/* ── ✓ / ✗ control, saves immediately ── */
function CheckCell({ row, check, onSave, onClear }) {
  const [val, setVal] = useState(check?.correct_value || "");
  const [note, setNote] = useState(check?.note || "");
  useEffect(() => {
    setVal(check?.correct_value || "");
    setNote(check?.note || "");
  }, [check?.id, check?.correct_value, check?.note]);
  const isWrong = check && check.verdict !== "correct";
  const wrongVerdict = row.status === "not_found" ? "missing" : "wrong";
  return (
    <div className="flex flex-col gap-1.5 min-w-[170px]">
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => (check?.verdict === "correct" ? onClear() : onSave({ verdict: "correct", correct_value: null, note: null }))}
          className="text-[11px] px-2 py-1 rounded-md font-bold"
          style={btn(GR, check?.verdict === "correct")}
          title={row.status === "not_found" ? "Correct — it really isn't in the source" : "Correct"}
        >
          ✓
        </button>
        <button
          type="button"
          onClick={() => (isWrong ? onClear() : onSave({ verdict: wrongVerdict, correct_value: val || null, note: note || null }))}
          className="text-[11px] px-2 py-1 rounded-md font-bold"
          style={btn(RED, isWrong)}
          title={row.status === "not_found" ? "It IS in the source — AI missed it" : "Wrong"}
        >
          {row.status === "not_found" ? "✗ it's there" : "✗"}
        </button>
      </div>
      {isWrong && (
        <>
          <input
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onBlur={() => val !== (check.correct_value || "") && onSave({ verdict: check.verdict, correct_value: val || null, note: note || null })}
            placeholder="correct value"
            className="px-2 py-1 rounded text-[11px] outline-none"
            style={inputStyle}
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (check.note || "") && onSave({ verdict: check.verdict, correct_value: val || null, note: note || null })}
            placeholder="note / where (optional)"
            className="px-2 py-1 rounded text-[11px] outline-none"
            style={inputStyle}
          />
        </>
      )}
    </div>
  );
}

/* ── one user's facts, as a documented table ── */
// "Page image 14" / "Photo candidate 2" etc. → a link that opens that exact
// picture (the facts run saves which image each label was), so a fact read
// from an image can be checked. Older runs don't have the list: re-extract.
const IMG_TOKEN = /(Page image|Photo candidate) \d+\b/i;
function SourceCell({ source, images }) {
  if (!source) return "—";
  const tok = source.match(IMG_TOKEN)?.[0]?.toLowerCase();
  const img = (images || []).find((im) =>
    tok ? im.label.match(IMG_TOKEN)?.[0]?.toLowerCase() === tok : im.label === source
  );
  if (!img) return source;
  return (
    <a href={img.url} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: "#6aa9ff" }} title={img.url}>
      {source} ↗
    </a>
  );
}

// Older facts runs didn't save which picture each label was. The labels are
// numbered from the saved scrape the same way the facts function does it
// (pageImages / photoCandidates there), so the list can be rebuilt from it —
// correct as long as the person wasn't re-scraped after this facts run.
function smallImageUrl(u) {
  if (u.hostname.endsWith("framerusercontent.com")) {
    u.searchParams.delete("width");
    u.searchParams.delete("height");
    u.searchParams.set("scale-down-to", "1024");
  } else if (u.hostname.endsWith("squarespace-cdn.com")) {
    u.searchParams.set("format", "1000w");
  } else if (u.hostname.endsWith("cdn.myportfolio.com") || u.hostname.endsWith("mir-s3-cdn-cf.behance.net")) {
    // already web-sized
  } else if (u.hostname.endsWith("cloudinary.com") && u.pathname.includes("/upload/") && !/\/upload\/[^/]*w_\d+/.test(u.pathname)) {
    u.pathname = u.pathname.replace("/upload/", "/upload/w_1000,c_limit/");
  }
  return u;
}
function imagesFromScrape(extracted) {
  const seen = new Set();
  const perPage = [];
  for (const p of extracted?.portfolio?.pages ?? []) {
    const imgs = [];
    for (const m of (p.text ?? "").matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) {
      let u;
      try {
        u = new URL(m[1], p.url);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol) || /\.(svg|gif|ico)(\?|$)/i.test(u.pathname) || /(logo|icon|favicon|sprite|arrow|badge)/i.test(u.pathname)) continue;
      const w = Number(u.searchParams.get("width") || u.searchParams.get("w") || 0);
      const h = Number(u.searchParams.get("height") || u.searchParams.get("h") || 0);
      if ((w && w < 300) || (h && h < 300)) continue;
      const key = u.origin + u.pathname;
      if (seen.has(key)) continue;
      seen.add(key);
      imgs.push(smallImageUrl(u).href);
    }
    if (imgs.length) perPage.push({ page: p.url ?? "", imgs, rank: /\/(about|about-me|me|bio|profile|resume|cv|contact|info)(\/|\.html?)?(\?|#|$)/i.test(p.url ?? "") ? 0 : perPage.length === 0 ? 1 : 2 });
  }
  perPage.sort((a, b) => a.rank - b.rank);
  const out = [];
  for (const pg of perPage.filter((x) => x.rank < 2)) for (const url of pg.imgs.splice(0, 4)) out.push({ url, page: pg.page });
  for (let round = 0; out.length < 24 && perPage.some((x) => x.imgs.length > round); round++) {
    for (const pg of perPage) {
      if (out.length >= 24) break;
      if (pg.imgs[round]) out.push({ url: pg.imgs[round], page: pg.page });
    }
  }
  const site = extracted?.portfolio?.photo_candidates ?? [];
  const platform = (extracted?.outlinks ?? [])
    .filter((o) => o.profile?.photo_url && o.profile.name_match !== false)
    .map((o) => ({ url: o.profile.photo_url }));
  const photos = [...site.slice(0, 1), ...platform, ...site.slice(1)];
  return [
    ...out.slice(0, 24).map((p, i) => ({ label: `Page image ${i + 1}`, url: p.url })),
    ...photos.map((p, i) => ({ label: `Photo candidate ${i + 1}`, url: p.url }))
  ];
}

function FactsDetail({ person, factsRow, checks, onBack, onRegenerate, regenerating, phase, error, onCheckSaved, reviewerEmail, onBuildAI, onViewAI }) {
  const sections = useMemo(() => buildRows(factsRow?.facts), [factsRow]);
  const byPath = useMemo(() => Object.fromEntries(checks.map((c) => [c.fact_path, c])), [checks]);
  const [err, setErr] = useState("");
  const added = checks.filter((c) => /\[\+\d+\]$/.test(c.fact_path));
  const total = sections.flatMap((s) => s.rows).filter((r) => r.path).length;
  const done = sections.flatMap((s) => s.rows).filter((r) => r.path && byPath[r.path]).length;
  const src = factsRow?.sources || {};
  const [scrapeImages, setScrapeImages] = useState(null);
  useEffect(() => {
    if (src.images || !person?.id) return;
    supabaseAdmin
      .from("profiles")
      .select("extracted_profile")
      .eq("id", person.id)
      .single()
      .then(({ data }) => setScrapeImages(imagesFromScrape(data?.extracted_profile)));
  }, [person?.id, src.images]);

  async function save(path, patch) {
    setErr("");
    const { error } = await supabaseAdmin.from("profile_fact_checks").upsert(
      {
        facts_id: factsRow.id,
        user_id: person.id,
        fact_path: path,
        field_key: path.split("[")[0],
        reviewer_email: reviewerEmail,
        updated_at: new Date().toISOString(),
        ...patch
      },
      { onConflict: "facts_id,fact_path" }
    );
    if (error) setErr(error.message);
    else onCheckSaved();
  }
  async function clear(path) {
    const { error } = await supabaseAdmin.from("profile_fact_checks").delete().eq("facts_id", factsRow.id).eq("fact_path", path);
    if (error) setErr(error.message);
    else onCheckSaved();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={onBack} className="text-xs px-3 py-1.5 rounded-lg font-semibold" style={{ background: "#161616", border: "1px solid #333", color: "#aaa" }}>
          ← all profiles
        </button>
        <button
          onClick={() => onRegenerate()}
          disabled={regenerating}
          className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
          style={{ background: "#161616", border: "1px solid #333", color: Y }}
          title="Runs the AI again on the same scraped data — checks stay attached to the old run"
        >
          ↻ re-extract
        </button>
        <button
          onClick={() => onRegenerate({ rescrape: true })}
          disabled={regenerating}
          className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
          style={{ background: "#161616", border: "1px solid #333", color: BLUE }}
          title="Re-read their portfolio & resume with the current scraper, then extract facts"
        >
          ⟳ re-scrape + extract
        </button>
        <button
          onClick={onBuildAI}
          disabled={regenerating}
          className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
          style={{ background: "#161616", border: `1px solid ${P}`, color: P }}
          title="Builds their AI profile report from the scraped resume/portfolio/linked work + these facts (ticked, corrected and added facts count as true)"
        >
          ✦ {person.ai_profile_status === "done" ? "rebuild" : "build"} AI profile
        </button>
        {person.ai_profile_status === "done" && (
          <button
            onClick={onViewAI}
            disabled={regenerating}
            className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
            style={{ background: "#161616", border: "1px solid #333", color: "#fff" }}
          >
            view AI profile
          </button>
        )}
        {regenerating && <span className="text-xs font-bold" style={{ color: Y }}>{phase || "working…"}</span>}
        {error && !regenerating && <span className="text-xs" style={{ color: RED }}>{error}</span>}
        <span className="text-xs ml-auto" style={{ color: MUTED }}>
          checked <b style={{ color: "#fff" }}>{done}</b> / {total}
          <span className="ml-3">accuracy <AccuracyCell acc={runAccuracy(checks, factsRow?.id)} /></span>
        </span>
      </div>

      {/* who + what the AI read */}
      <div className="rounded-xl p-4 flex gap-4 items-start" style={box}>
        {person.avatar_url ? (
          <img src={person.avatar_url} alt="" className="w-14 h-14 rounded-full object-cover shrink-0" />
        ) : (
          <div className="w-14 h-14 rounded-full shrink-0" style={{ background: "#1a1a1a" }} />
        )}
        <div className="min-w-0 text-xs flex flex-col gap-1" style={{ color: "#888" }}>
          <p className="text-white font-black text-base">{person.name || "—"}</p>
          <p>{person.email}</p>
          <p>
            portfolio ({portfolioType(person)}):{" "}
            {person.portfolio_link || person.portfolio_file_url ? (
              <a href={person.portfolio_link || person.portfolio_file_url} target="_blank" rel="noreferrer" className="underline" style={{ color: BLUE }}>
                open
              </a>
            ) : (
              "—"
            )}
            {"  ·  "}resume:{" "}
            {person.resume_link || person.resume_file_url ? (
              <a href={person.resume_link || person.resume_file_url} target="_blank" rel="noreferrer" className="underline" style={{ color: BLUE }}>
                open
              </a>
            ) : (
              "—"
            )}
          </p>
          <p style={{ color: MUTED }}>
            AI read: resume {src.resume ? `✓ (${src.resume.text_chars} chars)` : "✗"} · portfolio{" "}
            {src.portfolio ? `✓ ${src.portfolio.pages?.length || 0} page(s)` : "✗"} · {src.images_read ?? 0} images{src.page_images_total != null ? ` (site has ${src.page_images_total}${src.page_images_total > (src.images_read ?? 0) ? " — rest are project visuals, skipped" : ""})` : ""} ·{" "}
            {(src.documents_read || []).join(", ") || "no PDFs"} · {(src.linked_work || []).filter((l) => l.status === "opened").length} linked works opened
          </p>
          {/^plain fetch/i.test(src.portfolio?.rendered_with || "") && (
            <p style={{ color: "#f87171" }}>
              ⚠ The page reader (Jina) failed, so only the bare page text was read — no images, sub-pages, Behance/Dribbble. Reason: {src.portfolio.rendered_with.replace(/^plain fetch — headless render failed /, "")}
            </p>
          )}
          {(src.linked_work || []).some((l) => l.status === "failed") && (
            <p style={{ color: "#f87171" }}>
              ⚠ linked works that failed:{" "}
              {src.linked_work.filter((l) => l.status === "failed").map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="underline" style={{ marginRight: 10 }} title={l.note || ""}>
                  {l.type.replace("_", " ")}{l.note ? ` (${l.note.slice(0, 80)})` : ""}
                </a>
              ))}
            </p>
          )}
          {src.portfolio?.pages_unread?.length > 0 && (
            <p style={{ color: Y }}>
              ⚠ {src.portfolio.pages_unread.length} website page(s) not read:{" "}
              {src.portfolio.pages_unread.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="underline" style={{ marginRight: 8 }}>
                  {u.replace(/^https?:\/\/[^/]+/, "")}
                </a>
              ))}
            </p>
          )}
          {src.portfolio && (
            src.portfolio.contact_links ? (
              <p style={{ color: MUTED }}>
                links from page code: {src.portfolio.contact_links.emails?.length || 0} email · {src.portfolio.contact_links.phones?.length || 0} phone ·{" "}
                {src.portfolio.contact_links.socials?.length || 0} social · {src.portfolio.photo_candidates || 0} possible photo(s)
              </p>
            ) : (
              <p style={{ color: Y }}>
                ⚠ scraped with the old scraper — footer email/social links and photos weren't captured. Use "re-scrape + extract".
              </p>
            )
          )}
          {(src.platform_profiles || []).map((pf) => (
            <p key={pf.url} style={{ color: pf.read && pf.name_match !== false ? MUTED : Y }}>
              <a href={pf.url} target="_blank" rel="noreferrer" className="underline">
                {pf.platform} profile
              </a>
              :{" "}
              {!pf.read
                ? pf.status === "opened"
                  ? 'old scrape — use "re-scrape + extract"'
                  : `✗ ${pf.status}${pf.note ? ` — ${pf.note}` : ""}`
                : `✓ read${pf.photo ? " · photo found" : " · no photo there"}${pf.name_match === false ? " · ⚠ name differs — check it's the same person" : ""}`}
            </p>
          ))}
          {(src.resume?.note || src.portfolio?.note) && <p style={{ color: Y }}>scraper note: {[src.resume?.note, src.portfolio?.note].filter(Boolean).join(" · ")}</p>}
          <p style={{ color: "#444" }}>
            extracted {fmtDate(factsRow?.created_at)} · {factsRow?.provider}/{factsRow?.model}
          </p>
        </div>
      </div>

      {err && <p className="text-xs" style={{ color: RED }}>couldn't save: {err}</p>}

      {sections.map((s) => (
        <div key={s.title} className="rounded-xl overflow-x-auto" style={{ border: "1px solid #1e1e1e" }}>
          <p className="px-4 py-2 text-[11px] font-black uppercase tracking-widest" style={{ background: "#111", color: Y }}>
            {s.title}
          </p>
          <table className="w-full text-xs">
            <thead>
              <tr style={{ borderBottom: "1px solid #1a1a1a" }}>
                {["field", "value", "source", "evidence (exact text)", "how it decided", "check"].map((h) => (
                  <th key={h} className="px-3 py-2 text-left font-semibold" style={{ color: "#555" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r, i) => {
                if (r.header) {
                  return (
                    <tr key={`h-${r.key}`} style={{ background: "#0f0f0f", borderTop: "1px solid #1a1a1a" }}>
                      <td colSpan={6} className="px-3 py-2 font-bold" style={{ color: "#ccc" }}>
                        {r.label} <span className="font-normal" style={{ color: MUTED }}>— {r.extra}</span>
                      </td>
                    </tr>
                  );
                }
                if (r.addMissing) {
                  const mine = added.filter((c) => c.field_key === r.key);
                  return (
                    <Fragment key={`add-${r.key}`}>
                      {mine.map((c) => (
                        <tr key={c.fact_path} style={{ borderTop: "1px solid #161616", background: "#0d1320" }}>
                          <td className="px-3 py-2 font-bold" style={{ color: BLUE }}>
                            missed by AI
                          </td>
                          <td colSpan={4} className="px-3 py-2">
                            <AddedItem check={c} onSave={(patch) => save(c.fact_path, patch)} />
                          </td>
                          <td className="px-3 py-2">
                            <button onClick={() => clear(c.fact_path)} className="text-[11px]" style={{ color: MUTED }}>
                              remove
                            </button>
                          </td>
                        </tr>
                      ))}
                      <tr style={{ borderTop: "1px solid #161616" }}>
                        <td colSpan={6} className="px-3 py-1.5">
                          <button
                            onClick={() => save(`${r.key}[+${Date.now()}]`, { verdict: "missing", correct_value: null, note: null })}
                            className="text-[11px] font-bold"
                            style={{ color: BLUE }}
                          >
                            + add {r.label.toLowerCase().replace(/s$/, "")} the AI missed
                          </button>
                        </td>
                      </tr>
                    </Fragment>
                  );
                }
                const st = STATUS[r.status] || STATUS.not_found;
                const c = byPath[r.path];
                return (
                  <tr
                    key={r.path}
                    style={{
                      borderTop: "1px solid #161616",
                      background: c ? (c.verdict === "correct" ? "#0b140d" : "#170c0c") : i % 2 ? "#0a0a0a" : "#0c0c0c"
                    }}
                  >
                    <td className="px-3 py-2 align-top font-semibold whitespace-nowrap" style={{ color: "#999" }}>
                      {r.label}
                    </td>
                    <td className="px-3 py-2 align-top max-w-[260px]" style={{ color: r.status === "not_found" ? "#555" : "#eee" }}>
                      {r.path === "photo" && /^https?:\/\//i.test(r.value || "") ? (
                        <a href={r.value} target="_blank" rel="noreferrer" title={r.value}>
                          <PhotoCrop src={r.value} box={r.crop} />
                        </a>
                      ) : (
                        <span className="break-words">{r.value || "—"}</span>
                      )}
                      {r.sub && <div style={{ color: "#888" }}>{r.sub}</div>}
                      {r.url && (
                        <a href={/^https?:/i.test(r.url) ? r.url : `https://${r.url}`} target="_blank" rel="noreferrer" className="underline break-all" style={{ color: BLUE }}>
                          {r.url}
                        </a>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top max-w-[160px] break-words" style={{ color: "#888" }}>
                      <SourceCell source={r.source} images={src.images || scrapeImages} />
                    </td>
                    <td className="px-3 py-2 align-top max-w-[260px] break-words italic" style={{ color: "#aaa" }}>
                      {r.evidence ? `“${r.evidence}”` : "—"}
                    </td>
                    <td className="px-3 py-2 align-top max-w-[260px]">
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-bold" style={{ background: `${st.color}22`, color: st.color }}>
                        {st.label}
                      </span>
                      {r.reasoning && <div className="mt-1" style={{ color: "#888" }}>{r.reasoning}</div>}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <CheckCell row={r} check={c} onSave={(patch) => save(r.path, patch)} onClear={() => clear(r.path)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function AddedItem({ check, onSave }) {
  const [val, setVal] = useState(check.correct_value || "");
  const [note, setNote] = useState(check.note || "");
  return (
    <div className="flex gap-2 flex-wrap">
      <input
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={() => val !== (check.correct_value || "") && onSave({ verdict: "missing", correct_value: val || null, note: note || null })}
        placeholder="what the AI missed (e.g. 'Swiggy — app redesign, freelance')"
        className="flex-1 min-w-[220px] px-2 py-1 rounded text-[11px] outline-none"
        style={inputStyle}
      />
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => note !== (check.note || "") && onSave({ verdict: "missing", correct_value: val || null, note: note || null })}
        placeholder="where in the source (optional)"
        className="flex-1 min-w-[180px] px-2 py-1 rounded text-[11px] outline-none"
        style={inputStyle}
      />
    </div>
  );
}

/* ── accuracy across the cohort ── */
function Accuracy({ people, latest, checks }) {
  const latestIds = new Set(Object.values(latest).map((f) => f.id));
  const live = checks.filter((c) => latestIds.has(c.facts_id));
  if (!live.length) return null;

  const fieldLabel = (k) =>
    LISTS[k]?.label ||
    SECTIONS.flatMap((s) => s.keys).find(([key]) => key === k)?.[1] ||
    k;
  const byField = {};
  for (const c of live) {
    const f = (byField[c.field_key] ||= { correct: 0, wrong: 0, missing: 0 });
    f[c.verdict]++;
  }
  const typeOf = Object.fromEntries(people.map((p) => [p.id, portfolioType(p)]));
  const byType = {};
  for (const c of live) {
    const t = (byType[typeOf[c.user_id] || "?"] ||= { correct: 0, total: 0, users: new Set() });
    t.total++;
    t.users.add(c.user_id);
    if (c.verdict === "correct") t.correct++;
  }
  const totalCorrect = live.filter((c) => c.verdict === "correct").length;

  return (
    <div className="rounded-xl p-4 space-y-3" style={box}>
      <p className="text-xs font-black uppercase tracking-widest" style={{ color: P }}>
        accuracy so far — {pct(totalCorrect, live.length)} of {live.length} checked facts correct
      </p>
      <div className="grid md:grid-cols-2 gap-4">
        <table className="w-full text-xs">
          <thead>
            <tr>
              {["field", "✓", "✗ wrong", "missed", "accuracy"].map((h) => (
                <th key={h} className="text-left py-1 font-semibold" style={{ color: "#555" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(byField)
              .sort((a, b) => a[1].correct / (a[1].correct + a[1].wrong + a[1].missing) - b[1].correct / (b[1].correct + b[1].wrong + b[1].missing))
              .map(([k, f]) => {
                const t = f.correct + f.wrong + f.missing;
                return (
                  <tr key={k} style={{ borderTop: "1px solid #161616" }}>
                    <td className="py-1" style={{ color: "#ccc" }}>{fieldLabel(k)}</td>
                    <td style={{ color: GR }}>{f.correct}</td>
                    <td style={{ color: RED }}>{f.wrong}</td>
                    <td style={{ color: BLUE }}>{f.missing}</td>
                    <td className="font-bold" style={{ color: f.correct / t >= 0.8 ? GR : f.correct / t >= 0.5 ? Y : RED }}>
                      {pct(f.correct, t)}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        <table className="w-full text-xs self-start">
          <thead>
            <tr>
              {["portfolio type", "profiles", "checked", "accuracy"].map((h) => (
                <th key={h} className="text-left py-1 font-semibold" style={{ color: "#555" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(byType).map(([t, v]) => (
              <tr key={t} style={{ borderTop: "1px solid #161616" }}>
                <td className="py-1" style={{ color: "#ccc" }}>{t}</td>
                <td style={{ color: "#888" }}>{v.users.size}</td>
                <td style={{ color: "#888" }}>{v.total}</td>
                <td className="font-bold" style={{ color: "#fff" }}>{pct(v.correct, v.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── add people by email / partial email / name ── */
function parseTerms(text) {
  return text
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const email = line.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
      if (email) return { line, email: email.toLowerCase() };
      const paren = line.match(/\(([^)]+)\)/)?.[1]?.trim();
      return { line, partial: (paren || line).toLowerCase() };
    });
}

export default function ProfileFactsTab() {
  const [people, setPeople] = useState([]);
  const [latest, setLatest] = useState({}); // user_id → newest profile_facts row
  const [checks, setChecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(new Set());
  const [phase, setPhase] = useState({}); // user_id → what's running now
  const [rowErr, setRowErr] = useState({});
  const [bulk, setBulk] = useState(null);
  const [addText, setAddText] = useState("");
  const [addLog, setAddLog] = useState([]);
  const [me, setMe] = useState(null);
  const [aiView, setAiView] = useState(null); // row for the AI profile report modal

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setMe(data?.session?.user?.email || null));
  }, []);

  async function load() {
    setLoading(true);
    setLoadErr("");
    const { data: cohort, error } = await supabaseAdmin.from("profile_facts_cohort").select("user_id, added_at").order("added_at", { ascending: true });
    if (error) {
      setLoadErr(`${error.message} — has supabase/migrations/profile_facts.sql been run?`);
      setLoading(false);
      return;
    }
    const ids = (cohort || []).map((c) => c.user_id);
    if (!ids.length) {
      setPeople([]);
      setLatest({});
      setChecks([]);
      setLoading(false);
      return;
    }
    const [{ data: profs }, { data: facts }, { data: chks }] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, name, email, avatar_url, portfolio_link, portfolio_file_url, resume_link, resume_file_url, ai_profile_status, extracted_profile_updated_at")
        .in("id", ids),
      supabaseAdmin.from("profile_facts").select("id, user_id, facts, sources, provider, model, created_at").in("user_id", ids).order("created_at", { ascending: false }),
      supabaseAdmin.from("profile_fact_checks").select("*").in("user_id", ids)
    ]);
    const order = new Map(ids.map((id, i) => [id, i]));
    setPeople((profs || []).sort((a, b) => order.get(a.id) - order.get(b.id)));
    const newest = {};
    for (const f of facts || []) if (!newest[f.user_id]) newest[f.user_id] = f;
    setLatest(newest);
    setChecks(chks || []);
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function reloadChecks() {
    const ids = people.map((p) => p.id);
    if (!ids.length) return;
    const { data } = await supabaseAdmin.from("profile_fact_checks").select("*").in("user_id", ids);
    setChecks(data || []);
  }

  async function addPeople() {
    const terms = parseTerms(addText);
    const log = [];
    for (const t of terms) {
      let q = supabaseAdmin.from("profiles").select("id, name, email").limit(5);
      q = t.email ? q.ilike("email", t.email) : q.ilike("email", `${t.partial}%`);
      let { data } = await q;
      if (!t.email && !data?.length) {
        ({ data } = await supabaseAdmin.from("profiles").select("id, name, email").ilike("name", `%${t.partial}%`).limit(5));
      }
      if (data?.length === 1) {
        const { error } = await supabaseAdmin.from("profile_facts_cohort").upsert({ user_id: data[0].id, added_by_email: me }, { onConflict: "user_id" });
        log.push({ line: t.line, ok: !error, msg: error ? error.message : `added ${data[0].name || ""} <${data[0].email}>` });
      } else {
        log.push({ line: t.line, ok: false, msg: data?.length ? `${data.length} matches (${data.map((d) => d.email).join(", ")}) — paste the full email` : "no matching user" });
      }
    }
    setAddLog(log);
    if (log.some((l) => l.ok)) {
      setAddText(log.filter((l) => !l.ok).map((l) => l.line).join("\n"));
      load();
    }
  }

  async function remove(id) {
    if (!confirm("Remove this person from the cohort? Their extracted facts and checks are kept.")) return;
    await supabaseAdmin.from("profile_facts_cohort").delete().eq("user_id", id);
    if (openId === id) setOpenId(null);
    load();
  }

  // rescrape = re-read their resume/portfolio with the current scraper first
  // (only refreshes profiles.extracted_profile — the live AI profile is untouched)
  async function extract(id, { rescrape = false } = {}) {
    setBusy((s) => new Set([...s, id]));
    setRowErr((e) => ({ ...e, [id]: null }));
    try {
      if (rescrape) {
        setPhase((ph) => ({ ...ph, [id]: "re-scraping portfolio & resume…" }));
        await callScrape(id);
        setPeople((ps) => ps.map((p) => (p.id === id ? { ...p, extracted_profile_updated_at: new Date().toISOString() } : p)));
      }
      setPhase((ph) => ({ ...ph, [id]: "extracting facts…" }));
      const row = await callFacts(id);
      setLatest((l) => ({ ...l, [id]: row }));
      return true;
    } catch (e) {
      setRowErr((x) => ({ ...x, [id]: e.message }));
      return false;
    } finally {
      setPhase((ph) => ({ ...ph, [id]: null }));
      setBusy((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  // the AI profile report, shown in the same modal as the "ai profiles" tab
  async function viewAI(id, aiProfile) {
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id, name, email, portfolio_link, portfolio_file_url, resume_link, resume_file_url, social_links, ai_profile, ai_profile_updated_at")
      .eq("id", id)
      .single();
    if (error || !data) {
      setRowErr((x) => ({ ...x, [id]: `couldn't load the AI profile: ${error?.message || "not found"}` }));
      return;
    }
    setAiView({
      userId: data.id,
      name: data.name,
      email: data.email,
      portfolioLink: data.portfolio_link,
      portfolioFileUrl: data.portfolio_file_url,
      resumeLink: data.resume_link,
      resumeFileUrl: data.resume_file_url,
      socialLinks: data.social_links,
      aiProfile: aiProfile || data.ai_profile,
      aiProfileUpdatedAt: data.ai_profile_updated_at
    });
  }

  async function buildAI(id) {
    setBusy((s) => new Set([...s, id]));
    setRowErr((e) => ({ ...e, [id]: null }));
    setPhase((ph) => ({ ...ph, [id]: "building AI profile… (about a minute)" }));
    try {
      const profile = await callAnalyze(id);
      setPeople((ps) => ps.map((p) => (p.id === id ? { ...p, ai_profile_status: "done" } : p)));
      await viewAI(id, profile);
    } catch (e) {
      setRowErr((x) => ({ ...x, [id]: e.message }));
      setPeople((ps) => ps.map((p) => (p.id === id ? { ...p, ai_profile_status: "failed" } : p)));
    } finally {
      setPhase((ph) => ({ ...ph, [id]: null }));
      setBusy((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  const pending = people.filter((p) => !latest[p.id]);
  async function extractAll(list, opts) {
    setBulk({ done: 0, total: list.length, label: opts?.rescrape ? "re-scraping + extracting" : "extracting" });
    for (let i = 0; i < list.length; i++) {
      await extract(list[i].id, opts);
      setBulk((b) => ({ ...b, done: i + 1 }));
      // gentle on free-tier rate limits
      if (i < list.length - 1) await new Promise((r) => setTimeout(r, 8000));
    }
    setBulk(null);
  }

  const open = people.find((p) => p.id === openId);
  if (open && latest[open.id]) {
    return (
      <>
      <FactsDetail
        person={open}
        factsRow={latest[open.id]}
        checks={checks.filter((c) => c.facts_id === latest[open.id].id)}
        onBack={() => setOpenId(null)}
        onRegenerate={(opts) => extract(open.id, opts)}
        regenerating={busy.has(open.id)}
        phase={phase[open.id]}
        error={rowErr[open.id]}
        onCheckSaved={reloadChecks}
        reviewerEmail={me}
        onBuildAI={() => buildAI(open.id)}
        onViewAI={() => viewAI(open.id)}
      />
      {aiView && <ViewModal row={aiView} onClose={() => setAiView(null)} />}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl p-4 text-xs flex flex-col gap-2" style={{ ...box, color: "#888" }}>
        <p className="font-black uppercase tracking-widest" style={{ color: P }}>
          profile facts — facts first
        </p>
        <p>
          For each person, the AI pulls plain facts from their resume & portfolio — with <b style={{ color: "#fff" }}>where it found each one</b>, the{" "}
          <b style={{ color: "#fff" }}>exact text</b>, and <b style={{ color: "#fff" }}>how it decided</b>. Open a profile and tick <b style={{ color: GR }}>✓</b> or{" "}
          <b style={{ color: RED }}>✗</b> (add the right value when it's wrong). Saves instantly. Age, DOB and gender are only shown when the person states them — never
          guessed.
        </p>
      </div>

      {/* add people */}
      <div className="rounded-xl p-4 flex flex-col gap-2" style={box}>
        <p className="text-xs font-bold" style={{ color: "#aaa" }}>
          add people — one per line: email, start of email, or "Name (email)"
        </p>
        <textarea
          value={addText}
          onChange={(e) => setAddText(e.target.value)}
          rows={3}
          placeholder={"kashish singh (work.kashishsingh@gmail.com)\nishan.mishra.sod23"}
          className="px-3 py-2 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
        <div className="flex items-center gap-3">
          <button onClick={addPeople} disabled={!addText.trim()} className="text-xs px-4 py-1.5 rounded-lg font-black disabled:opacity-40" style={{ background: Y, color: "#000" }}>
            add to cohort
          </button>
        </div>
        {addLog.length > 0 && (
          <div className="text-[11px] flex flex-col gap-0.5">
            {addLog.map((l, i) => (
              <span key={i} style={{ color: l.ok ? GR : RED }}>
                {l.ok ? "✓" : "✗"} {l.line} — {l.msg}
              </span>
            ))}
          </div>
        )}
      </div>

      <Accuracy people={people} latest={latest} checks={checks} />

      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs" style={{ color: MUTED }}>
          {people.length} in cohort · {people.length - pending.length} extracted
        </span>
        <button onClick={load} disabled={!!bulk} className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40" style={{ background: "#111", border: "1px solid #333", color: Y }}>
          ↻ refresh
        </button>
        {bulk ? (
          <span className="text-xs font-bold" style={{ color: Y }}>
            {bulk.label} {bulk.done}/{bulk.total}… (keep this tab open)
          </span>
        ) : (
          <>
            <button
              onClick={() => extractAll(pending)}
              disabled={!pending.length}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
              style={{ background: "#161616", border: "1px solid #333", color: GR }}
            >
              ▶ extract facts for all not done ({pending.length})
            </button>
            <button
              onClick={() => confirm(`Re-scrape ${people.length} portfolios/resumes with the current scraper, then extract facts again? Takes ~1–2 min per person. Live AI profiles are not changed.`) && extractAll(people, { rescrape: true })}
              disabled={!people.length}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
              style={{ background: "#161616", border: "1px solid #333", color: BLUE }}
              title="Use when scraped data is old — picks up footer email/social links, photos and links to resumes"
            >
              ⟳ re-scrape + extract all ({people.length})
            </button>
          </>
        )}
      </div>

      {loadErr && <p className="text-xs" style={{ color: RED }}>{loadErr}</p>}

      <div className="rounded-xl border overflow-x-auto" style={{ borderColor: "#222" }}>
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: "#111", borderBottom: "1px solid #222" }}>
              {["name", "email", "portfolio", "resume", "facts", "checked", "accuracy", "actions"].map((h) => (
                <th key={h} className="px-4 py-3 text-left font-semibold" style={{ color: "#555" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center" style={{ color: "#444" }}>
                  loading…
                </td>
              </tr>
            )}
            {!loading && !people.length && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center" style={{ color: "#444" }}>
                  no one in the cohort yet — add people above
                </td>
              </tr>
            )}
            {people.map((p, i) => {
              const f = latest[p.id];
              const total = f ? checkableCount(f.facts) : 0;
              const mine = f ? checks.filter((c) => c.facts_id === f.id && !/\[\+\d+\]$/.test(c.fact_path)) : [];
              const working = busy.has(p.id);
              return (
                <tr key={p.id} style={{ borderBottom: "1px solid #1a1a1a", background: i % 2 ? "#0a0a0a" : "#0d0d0d" }}>
                  <td className="px-4 py-3 font-semibold text-white">{p.name || "—"}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: MUTED }}>{p.email}</td>
                  <td className="px-4 py-3 text-xs">
                    {p.portfolio_link || p.portfolio_file_url ? (
                      <a href={p.portfolio_link || p.portfolio_file_url} target="_blank" rel="noreferrer" className="underline" style={{ color: BLUE }}>
                        {portfolioType(p)}
                      </a>
                    ) : (
                      <span style={{ color: "#444" }}>—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {p.resume_link || p.resume_file_url ? (
                      <a href={p.resume_link || p.resume_file_url} target="_blank" rel="noreferrer" className="underline" style={{ color: BLUE }}>
                        open
                      </a>
                    ) : (
                      <span style={{ color: "#444" }}>—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: f ? GR : "#555" }}>
                    {working ? <span style={{ color: Y }}>{phase[p.id] || "working…"}</span> : f ? fmtDate(f.created_at) : "not extracted"}
                    <div className="text-[10px]" style={{ color: "#555" }}>scraped {p.extracted_profile_updated_at ? fmtDate(p.extracted_profile_updated_at) : "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: mine.length && mine.length >= total ? GR : "#888" }}>
                    {f ? `${mine.length} / ${total}` : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">{f ? <AccuracyCell acc={runAccuracy(checks, f.id)} /> : "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setOpenId(p.id)}
                        disabled={!f}
                        className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-30"
                        style={{ background: "#161616", border: "1px solid #333", color: "#fff" }}
                      >
                        open
                      </button>
                      <button
                        onClick={() => extract(p.id)}
                        disabled={working || !!bulk}
                        className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
                        style={{ background: "#161616", border: "1px solid #333", color: Y }}
                      >
                        {f ? "re-extract" : "extract"}
                      </button>
                      <button
                        onClick={() => extract(p.id, { rescrape: true })}
                        disabled={working || !!bulk}
                        className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
                        style={{ background: "#161616", border: "1px solid #333", color: BLUE }}
                        title="Re-read their portfolio & resume with the current scraper, then extract facts"
                      >
                        re-scrape
                      </button>
                      <button onClick={() => remove(p.id)} className="text-[11px]" style={{ color: "#555" }}>
                        remove
                      </button>
                    </div>
                    {rowErr[p.id] && (
                      <p className="text-[10px] mt-1 max-w-[260px]" style={{ color: RED }}>
                        {rowErr[p.id]}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
