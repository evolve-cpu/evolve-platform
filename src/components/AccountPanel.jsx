import { useEffect, useRef, useState } from "react";
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Cell,
  LabelList,
  LineChart,
  Line,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";
import { supabase } from "../supabaseClient";
import { useAuth } from "../hooks/useAuth";
import { slugify } from "../lib/slug";
import { QUESTIONS } from "../pages/Onboarding/questions";
import { TrialClockBadge } from "./TrialBadge";
import { useMembership, MEMBERSHIP_ICONS } from "./membership/MembershipProvider";
import {
  CompetencyMatrix,
  SkillDonut,
  SkillChipGroups,
  SpiralTimeline
} from "./profile/ProfileInfographics";
import { VerifyCard, VerifyFlowModal } from "./profile/VerifyFlow";
import { ctaSlug, ctaArea } from "../utils/analytics";

// Portfolio & Resume / AI-profile tab is still in testing — keep this false
// on main. On merges from development this line should conflict (development
// keeps it true), which is the point: it forces a conscious choice instead of
// silently shipping the test feature to production.
// const ENABLE_PORTFOLIO_AI = false;
const ENABLE_PORTFOLIO_AI = true;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/* ── shared bits ──────────────────────────────────────────────────────── */
function BackHeader({ title, onBack }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="flex items-center gap-1.5 text-white/50 hover:text-white text-sm font-semibold w-fit transition-colors"
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
        <path
          d="M12.5 15L7.5 10L12.5 5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {title}
    </button>
  );
}

export function UserIcon({ className }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M4.5 20c1.5-3.8 4.8-6 7.5-6s6 2.2 7.5 6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function InvoiceIcon({ className }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <path
        d="M6 3h9l4 4v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9 10h6M9 14h6M9 18h3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LogOutIcon({ className }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <path
        d="M9 21H5a1 1 0 01-1-1V4a1 1 0 011-1h4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 17l5-5-5-5M21 12H9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TrashIcon({ className }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <path
        d="M4 7h16M9 7V4h6v3M6 7l1 13a1 1 0 001 1h8a1 1 0 001-1l1-13"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 11v6M14 11v6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

// how each onboarding answer should be edited here — mirrors the shape each
// question's own parse()/chips already use in src/pages/Onboarding/questions.js.
// Anything not listed falls back to a plain text input (country, school_name,
// motivation, work_type — all free text in practice even though a couple of
// them also carry suggestion chips there).
const CHIP_SINGLE = new Set([
  "persona",
  "standard",
  "learning_method",
  "level"
]);
const CHIP_MULTI_ARRAY = new Set(["learning_modes", "discipline", "intent"]);
const CHIP_MULTI_STRING = new Set(["stream"]); // stored as a joined string, edited as chips

function ChipField({ options, value, onChange, multi }) {
  const selected = multi ? value || [] : value;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = multi ? selected.includes(opt) : selected === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => {
              if (multi) {
                onChange(
                  active
                    ? selected.filter((v) => v !== opt)
                    : [...selected, opt]
                );
              } else {
                onChange(opt);
              }
            }}
            className={`text-[11px] font-semibold px-3 py-1.5 rounded-full border transition-colors ${
              active
                ? "border-evolve-yellow/50 bg-evolve-yellow/[0.12] text-evolve-yellow"
                : "border-[#373737] text-white/50 hover:bg-[#232325] hover:border-white/20"
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

function fmtRupees(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function fmtDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

/* ── the 4-item menu (used as its own panel on mobile — desktop uses the
   floating dropdown in PublicProfile.jsx instead) ───────────────────────── */
export function AccountMenuList({
  onSelect,
  onBack,
  onLogOut,
  onDeleteAccount
}) {
  const items = [
    { key: "account", label: "My Account", Icon: UserIcon },
    { key: "invoice", label: "Invoice", Icon: InvoiceIcon },
    { key: "logout", label: "Log Out", Icon: LogOutIcon },
    { key: "delete", label: "Delete Account", Icon: TrashIcon, danger: true }
  ];
  return (
    <div className="flex flex-col gap-6">
      <BackHeader title="Back" onBack={onBack} />
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <button data-cta={`app_account_menu_${item.key}`}
            key={item.key}
            type="button"
            onClick={() => {
              if (item.key === "logout") return onLogOut();
              if (item.key === "delete") return onDeleteAccount();
              onSelect(item.key);
            }}
            className={`flex items-center justify-between rounded-2xl px-4 py-3.5 border border-[#373737] hover:bg-[#232325] transition-colors ${
              item.danger ? "text-red-400" : "text-white"
            }`}
          >
            <span className="flex items-center gap-3 font-semibold text-sm">
              <item.Icon
                className={item.danger ? "text-red-400" : "text-white/60"}
              />
              {item.label}
            </span>
            {!item.danger && (
              <svg
                width="16"
                height="16"
                viewBox="0 0 20 20"
                fill="none"
                className="text-white/30"
              >
                <path
                  d="M7.5 5L12.5 10L7.5 15"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── Portfolio & Resume — profile-building test flow ─────────────────────
   Lets someone paste a link or upload a file for each of portfolio/resume,
   then kicks off the extract-profile-data edge function and shows the raw
   scraped text back as a preview "profile" (no AI summarization layer yet —
   this is deliberately the pre-LLM output, not a finished profile). ─────── */

const PORTFOLIO_ACCEPTED_TYPES = ".pdf,.pptx,.ppt,.odp,.zip";
const RESUME_ACCEPTED_TYPES = ".pdf,.doc,.docx";
const MAX_FILE_MB = 10;

function SourceEditor({
  mode,
  setMode,
  linkValue,
  setLinkValue,
  file,
  setFile,
  accept,
  placeholder
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <button data-cta="app_profile_source_mode_link"
          type="button"
          onClick={() => setMode("link")}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded-full border transition-colors ${
            mode === "link"
              ? "border-evolve-yellow/50 bg-evolve-yellow/[0.12] text-evolve-yellow"
              : "border-[#373737] text-white/50 hover:border-white/20"
          }`}
        >
          paste a link
        </button>
        <button data-cta="app_profile_source_mode_file"
          type="button"
          onClick={() => setMode("file")}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded-full border transition-colors ${
            mode === "file"
              ? "border-evolve-yellow/50 bg-evolve-yellow/[0.12] text-evolve-yellow"
              : "border-[#373737] text-white/50 hover:border-white/20"
          }`}
        >
          upload a file
        </button>
      </div>
      {mode === "link" ? (
        <input
          type="url"
          value={linkValue}
          onChange={(e) => setLinkValue(e.target.value)}
          placeholder={placeholder}
          className="w-full text-sm text-white outline-none border border-[#373737] rounded-xl px-4 py-3 transition-colors focus:border-evolve-yellow/60"
          style={{ backgroundColor: "rgba(255,255,255,0.03)" }}
        />
      ) : (
        <div>
          <input
            type="file"
            accept={accept}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > MAX_FILE_MB * 1024 * 1024) {
                alert(`file must be under ${MAX_FILE_MB}MB`);
                return;
              }
              setFile(f);
            }}
            className="w-full text-xs text-white/60 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#373737] file:bg-transparent file:text-white/70 file:text-xs"
          />
          {file && <p className="text-white/40 text-xs mt-1.5">{file.name}</p>}
        </div>
      )}
    </div>
  );
}

function ClippedText({ text, rawLength, previewLen = 600 }) {
  const [expanded, setExpanded] = useState(false);
  if (!text) return null;
  const isClipped = text.length > previewLen;
  const shown = expanded || !isClipped ? text : text.slice(0, previewLen) + "…";
  const totalChars = rawLength ?? text.length;
  const wasTruncatedServerSide = rawLength != null && rawLength > text.length;
  return (
    <div>
      <p className="text-white/60 text-xs mt-1 whitespace-pre-wrap">{shown}</p>
      <div className="flex items-center gap-3 mt-1">
        {isClipped && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-evolve-yellow text-[11px] font-semibold hover:opacity-80"
          >
            {expanded ? "show less" : "show full text"}
          </button>
        )}
        <span className="text-white/25 text-[11px]">
          {totalChars.toLocaleString()} characters captured
          {wasTruncatedServerSide ? " (capped)" : ""}
        </span>
      </div>
    </div>
  );
}

// same-source check for the debug preview below — compares what this
// extraction actually ran against (data.portfolio/resume.source_url, set
// server-side to the exact link it fetched) to whatever's currently saved,
// so a mismatch (stale preview from before the last edit, extraction that
// silently didn't rerun, etc.) is visible instead of quietly misleading.
function normalizeSource(url) {
  return (url || "").trim().toLowerCase().replace(/\/$/, "");
}

function StaleSourceWarning({ label, extractedFrom, currentSource }) {
  if (!extractedFrom || !currentSource) return null;
  if (normalizeSource(extractedFrom) === normalizeSource(currentSource))
    return null;
  return (
    <div className="rounded-lg border border-red-400/30 bg-red-400/[0.06] px-3 py-2 flex flex-col gap-1">
      <p className="text-red-400 text-[11px] font-bold">
        This preview doesn't match your current {label}
      </p>
      <p className="text-white/50 text-[11px] leading-snug">
        Extracted from{" "}
        <span className="text-white/70 break-all">{extractedFrom}</span>, but
        your saved {label} is now{" "}
        <span className="text-white/70 break-all">{currentSource}</span>. Click
        "Save & build profile" again to refresh it.
      </p>
    </div>
  );
}

function ExtractedProfilePreview({
  data,
  currentPortfolioSource,
  currentResumeSource
}) {
  return (
    <div
      className="border border-[#373737] rounded-xl p-4 flex flex-col gap-4"
      style={{ backgroundColor: "rgba(255,255,255,0.02)" }}
    >
      <div>
        <p className="text-evolve-yellow text-xs font-bold mb-1">
          Preview — raw extracted profile
        </p>
        <p className="text-white/40 text-xs">{data.note}</p>
      </div>

      {data.portfolio && (
        <div className="flex flex-col gap-2">
          <p className="text-white text-xs font-semibold">Portfolio</p>
          <StaleSourceWarning
            label="portfolio link"
            extractedFrom={data.portfolio.source_url}
            currentSource={currentPortfolioSource}
          />
          {data.portfolio.rendered_with && (
            <p className="text-white/30 text-[11px]">
              {data.portfolio.rendered_with}
            </p>
          )}
          {data.portfolio.note && (
            <p className="text-white/40 text-xs">{data.portfolio.note}</p>
          )}
          {(data.portfolio.pages || []).map((p, i) => (
            <div key={i} className="border-t border-[#2a2a2a] pt-2">
              <p className="text-white/50 text-[11px] flex items-center gap-1.5">
                <span
                  className={p.ok ? "text-evolve-inchworm" : "text-red-400"}
                >
                  {p.ok ? "✓" : "✗"}
                </span>
                <span className="truncate">{p.url}</span>
              </p>
              {p.screenshot_urls?.length > 0 && (
                <div className="flex gap-2 overflow-x-auto mt-2 pb-1">
                  {p.screenshot_urls.map((shotUrl, si) => (
                    <a
                      key={si}
                      href={shotUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-shrink-0"
                    >
                      <img
                        src={shotUrl}
                        alt=""
                        className="h-40 rounded-lg border border-[#2a2a2a] hover:border-evolve-yellow/40 transition-colors"
                      />
                    </a>
                  ))}
                </div>
              )}
              {p.screenshot_debug && (
                <p className="text-white/25 text-[10px] mt-1 font-mono break-all">
                  {p.screenshot_debug}
                </p>
              )}
              <ClippedText text={p.text} rawLength={p.raw_length} />
            </div>
          ))}
        </div>
      )}

      {data.resume && (
        <div className="flex flex-col gap-2 border-t border-[#2a2a2a] pt-3">
          <p className="text-white text-xs font-semibold">Resume</p>
          <StaleSourceWarning
            label="resume"
            extractedFrom={data.resume.source_url}
            currentSource={currentResumeSource}
          />
          <p className="text-white/50 text-[11px] truncate">
            {data.resume.source_url}
          </p>
          {data.resume.note && (
            <p className="text-white/40 text-xs">{data.resume.note}</p>
          )}
          <ClippedText
            text={data.resume.text}
            rawLength={data.resume.raw_length}
          />
        </div>
      )}
    </div>
  );
}

/* ── AI Profile Reveal — the Gemini-analyzed profile. Role/Niche/Domain/
   Sector/Location stay as tags (they're identity, not magnitude — charting
   a label doesn't make it truer). Everything that IS a real score or ratio
   gets a real chart: a radar for the five qualitative signals together, a
   ranked bar for tool emphasis, a donut for the validation ratio, and a
   hero ring for the composite score — all derived from data already on the
   profile, nothing fabricated to look more precise than it is. ─────────── */

const YELLOW = "#FFD007";
const TRACK = "rgba(255,255,255,0.08)";
const LEADERSHIP_BLUE = "#7FB8FF";
const COMMUNITY_PURPLE = "#C58CFF";

const STRENGTH_LEVELS = {
  high: 3,
  strong: 3,
  medium: 2,
  partial: 2,
  low: 1,
  absent: 0
};
const TEAM_LEVELS = { leadership: 3, collaborative: 2, mixed: 2, solo: 1 };

function levelOf(v) {
  return STRENGTH_LEVELS[String(v || "").toLowerCase()] ?? 0;
}

function computeSkillAxes(profile) {
  return [
    {
      axis: "Business",
      value: levelOf(profile?.understanding_of_business?.score)
    },
    { axis: "Clarity", value: levelOf(profile?.foundational_clarity?.score) },
    {
      axis: "Leadership",
      value:
        TEAM_LEVELS[
          String(profile?.team_work_proficiency?.mode || "").toLowerCase()
        ] ?? 0
    },
    { axis: "Learning", value: profile?.learning?.present ? 3 : 0 },
    { axis: "Community", value: profile?.contributing_back?.present ? 3 : 0 }
  ];
}

function Tag({ children }) {
  if (!children) return null;
  return (
    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-[#373737] text-white/60">
      {children}
    </span>
  );
}

// shared hover affordance for every bar/meter/chart below — hovering the
// trigger reveals the metric/evidence behind it instead of leaving the bar
// purely decorative. Local state instead of a positioning library since
// every trigger lives inside scrollable card content, never near a
// viewport edge.
function HoverPanel({ trigger, children, className = "" }) {
  const [open, setOpen] = useState(false);
  if (!children) return trigger;
  return (
    <div
      className={`relative ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      tabIndex={0}
    >
      {trigger}
      {open && (
        <div
          className="absolute z-20 bottom-full left-0 mb-2 w-56 rounded-xl border border-white/10 bg-[#0d0d0f] p-3 shadow-xl"
          role="tooltip"
        >
          {children}
        </div>
      )}
    </div>
  );
}

// function nameFromPortfolioUrl(url) {
//   if (!url) return null;
//   try {
//     const { pathname } = new URL(url);
//     const name = pathname.split("/").pop();
//     return name || null;
//   } catch {
//     return null;
//   }
// }

// dark-styled recharts tooltip content, shared by every chart below instead
// of recharts' default light tooltip box.
function ChartTooltip({ active, payload, label, formatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0d0d0f] p-3 shadow-xl max-w-[220px]">
      {label != null && (
        <p className="text-white/40 text-[10px] uppercase tracking-wide mb-1.5">
          {label}
        </p>
      )}
      <div className="flex flex-col gap-1">
        {payload.map((p, i) => {
          const row = formatter
            ? formatter(p)
            : { label: p.name, value: p.value };
          if (!row) return null;
          return (
            <div key={i} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-white/60 text-[11px]">
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: p.color || p.fill || YELLOW }}
                />
                {row.label}
              </span>
              <span className="text-white text-[11px] font-bold flex-shrink-0">
                {row.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SkillRadarChart({ axes }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={axes} outerRadius="72%">
          <PolarGrid stroke="rgba(255,255,255,0.12)" />
          <PolarAngleAxis
            dataKey="axis"
            tick={{ fill: "rgba(255,255,255,0.55)", fontSize: 11 }}
          />
          <Radar
            dataKey="value"
            stroke={YELLOW}
            fill={YELLOW}
            fillOpacity={0.35}
            strokeWidth={2}
            isAnimationActive
          />
          <Tooltip
            content={
              <ChartTooltip
                formatter={(p) => ({
                  label: p.payload?.axis,
                  value: `${p.value}/3`
                })}
              />
            }
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

const KNOWN_TOOL_NAMES = [
  "Figma",
  "FigJam",
  "Sketch",
  "Framer",
  "Webflow",
  "Adobe XD",
  "Photoshop",
  "Illustrator",
  "InDesign",
  "After Effects",
  "Premiere Pro",
  "Blender",
  "Cinema 4D",
  "Miro",
  "Notion",
  "Jira",
  "Maze",
  "Hotjar",
  "Google Analytics",
  "HTML",
  "CSS",
  "JavaScript",
  "React",
  "Spline",
  "Canva",
  "Procreate",
  "Midjourney",
  "ChatGPT"
];

function inferToolRowsFromProfile(profile) {
  const explicit = [...(profile?.tool_proficiency || [])].filter(
    (t) => t?.name
  );
  const seen = new Set(explicit.map((t) => t.name.toLowerCase()));
  const haystack = JSON.stringify({
    skills: profile?.skills,
    works: profile?.notable_works,
    highlights: profile?.recruiter_highlights,
    ai: profile?.ai_proficiency,
    summary: profile?.summary
  }).toLowerCase();

  const inferred = [];
  for (const name of KNOWN_TOOL_NAMES) {
    const key = name.toLowerCase();
    if (seen.has(key) || !haystack.includes(key)) continue;
    inferred.push({ name, emphasis: 1, inferred: true });
    seen.add(key);
  }

  for (const name of profile?.ai_proficiency?.tools || []) {
    if (!name || seen.has(String(name).toLowerCase())) continue;
    inferred.push({ name, emphasis: 1, inferred: true });
    seen.add(String(name).toLowerCase());
  }

  return [...explicit, ...inferred];
}

const TOOL_EMPHASIS_READ = {
  1: "appears once",
  2: "used meaningfully",
  3: "central to their workflow"
};

function ToolBarChart({ tools }) {
  const rows = [...(tools || [])]
    .filter((t) => t?.name)
    .sort((a, b) => (b.emphasis || 0) - (a.emphasis || 0))
    .slice(0, 8);
  if (!rows.length) {
    return (
      <div className="rounded-xl border border-white/10 bg-black/10 p-4">
        <p className="text-white/45 text-xs leading-snug">
          No tool names were detected in the analyzed portfolio or resume.
        </p>
      </div>
    );
  }
  return (
    <div style={{ height: Math.max(rows.length * 34, 100) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 0, right: 24, bottom: 0, left: 0 }}
        >
          <XAxis type="number" domain={[0, 3]} hide />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            tick={{ fill: "rgba(255,255,255,0.7)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            content={
              <ChartTooltip
                formatter={(p) => ({
                  label: p.payload?.name,
                  value:
                    TOOL_EMPHASIS_READ[p.payload?.emphasis] ||
                    `${p.payload?.emphasis}/3`
                })}
              />
            }
          />
          <Bar
            dataKey="emphasis"
            radius={[0, 6, 6, 0]}
            barSize={12}
            isAnimationActive
          >
            {rows.map((r, i) => (
              <Cell
                key={i}
                fill={YELLOW}
                fillOpacity={0.4 + (r.emphasis || 0) * 0.2}
              />
            ))}
            <LabelList
              dataKey="emphasis"
              position="right"
              formatter={(v) => "●".repeat(v)}
              fill={YELLOW}
              fontSize={10}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function SignalEvidence({ label, badge, points }) {
  const list = Array.isArray(points)
    ? points.filter(Boolean)
    : points
      ? [points]
      : [];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-white/40 text-[11px] uppercase tracking-wide">
          {label}
        </p>
        {badge}
      </div>
      {list.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {list.map((pt, i) => (
            <span
              key={i}
              title={pt}
              className="max-w-full rounded-full border border-white/10 bg-white/[0.03] px-2 py-1 text-white/55 text-[11px] leading-snug"
            >
              {pt}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function StatTile({ label, value }) {
  return (
    <div className="flex flex-col gap-0.5 border border-[#2a2a2a] rounded-xl px-4 py-3 bg-white/[0.02]">
      <span className="text-white text-xl font-bold">{value}</span>
      <span className="text-white/40 text-[10px] uppercase tracking-wide">
        {label}
      </span>
    </div>
  );
}

function SignalMetric({ label, value, max = 3, tone = YELLOW, evidence }) {
  const safeValue = Math.max(0, Math.min(max, value || 0));
  const pct = max > 0 ? (safeValue / max) * 100 : 0;
  const points = (
    Array.isArray(evidence) ? evidence : evidence ? [evidence] : []
  ).filter(Boolean);
  const body = (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3 flex flex-col gap-2 cursor-default">
      <div className="flex items-center justify-between gap-2">
        <span className="text-white/65 text-xs font-semibold">{label}</span>
        <span className="text-white/35 text-[10px] font-bold">
          {safeValue}/{max}
        </span>
      </div>
      <div
        className="h-1.5 rounded-full overflow-hidden"
        style={{ background: TRACK }}
      >
        <div
          className="h-full rounded-full"
          style={{ width: `${pct}%`, background: tone }}
        />
      </div>
      <div className="grid grid-cols-3 gap-1">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className="h-5 rounded-md border"
            style={{
              borderColor: n <= safeValue ? tone : "rgba(255,255,255,0.08)",
              background:
                n <= safeValue ? `${tone}22` : "rgba(255,255,255,0.02)"
            }}
          />
        ))}
      </div>
    </div>
  );
  if (!points.length) return body;
  return (
    <HoverPanel trigger={body} className="w-full">
      <p className="text-white/40 text-[10px] uppercase tracking-wide mb-1.5">
        {label} · {safeValue}/{max}
      </p>
      <div className="flex flex-col gap-1">
        {points.map((pt, i) => (
          <p key={i} className="text-white/70 text-[11px] leading-snug">
            {pt}
          </p>
        ))}
      </div>
    </HoverPanel>
  );
}

function FactStrip({ items }) {
  const list = items.filter(
    (item) => item.value && item.value !== "Not specified"
  );
  if (!list.length) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
      {list.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border border-white/10 bg-white/[0.025] p-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-white/35 text-[10px] uppercase tracking-wide">
              {item.label}
            </span>
            <span
              className="w-7 h-1 rounded-full"
              style={{ background: item.tone || YELLOW }}
            />
          </div>
          <p className="text-white/75 text-xs font-semibold leading-snug">
            {item.value}
          </p>
        </div>
      ))}
    </div>
  );
}

// evidence behind each of the five growth axes, pulled from the same source
// fields computeSkillAxes already reads — so hovering a Signal Meter or a
// Skill Signal radar point shows the specific fact the score is built on.
function axisEvidenceMap(profile) {
  return {
    Business: profile?.understanding_of_business?.key_points,
    Clarity: profile?.foundational_clarity?.key_points,
    Leadership: profile?.team_work_proficiency?.key_points,
    Learning: profile?.learning?.key_points,
    Community: profile?.contributing_back?.types
  };
}

// Fallback for profiles saved before competency_matrix/skill_profile/
// technical-soft-interpersonal skills existed on the schema — degrades to
// something reasonable from the older fields instead of rendering empty.
function deriveCompetencyMatrix(profile, axes) {
  const evidence = axisEvidenceMap(profile);
  const byAxis = Object.fromEntries(axes.map((a) => [a.axis, a.value]));
  return [
    {
      axis: "Design Core",
      score: byAxis.Clarity ?? 0,
      evidence: evidence.Clarity || []
    },
    {
      axis: "Collaboration",
      score: byAxis.Leadership ?? 0,
      evidence: evidence.Leadership || []
    },
    {
      axis: "Business Understanding",
      score: byAxis.Business ?? 0,
      evidence: evidence.Business || []
    },
    {
      axis: "Leadership",
      score: byAxis.Leadership ?? 0,
      evidence: evidence.Leadership || []
    },
    {
      axis: "Continuous Learning",
      score: byAxis.Learning ?? 0,
      evidence: evidence.Learning || []
    }
  ];
}

function deriveSkillProfile(profile) {
  const skills = (profile?.skills || []).filter((s) => s?.skill);
  if (!skills.length) return [];
  return [
    {
      category: "Design Skills",
      pct: 100,
      subskills: skills.map((s) => s.skill),
      tools: (profile?.tool_proficiency || [])
        .map((t) => t?.name)
        .filter(Boolean),
      domain: profile?.domain || "Not specified",
      sector: profile?.sector || "Not specified"
    }
  ];
}

function SignalMeterGrid({ profile, axes }) {
  const evidence = axisEvidenceMap(profile);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Signal Meters
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {axes.map((a) => (
          <SignalMetric
            key={a.axis}
            label={a.axis}
            value={a.value}
            evidence={evidence[a.axis]}
          />
        ))}
        {profile?.ai_proficiency?.present && (
          <SignalMetric
            label="AI"
            value={2}
            tone={STRONG_GREEN}
            evidence={profile.ai_proficiency.tools}
          />
        )}
      </div>
    </div>
  );
}

const DIMENSION_SCORE_LEVELS = {
  strong: 4,
  good: 3,
  partial: 2,
  developing: 2,
  unclear: 1,
  weak: 1
};
const STRONG_GREEN = "#8DD57C";
const GROWTH_AMBER = "#FFB14F";

function isStrongDimension(score) {
  return (DIMENSION_SCORE_LEVELS[String(score || "").toLowerCase()] ?? 1) >= 3;
}

// the strong-zones/growth-zones map — the single place a strength or a
// growth area shows up now, derived entirely from dimension_ratings and
// color-coded instead of written as a critique sentence someone has to
// weigh and verify against the portfolio itself.
function ZoneCard({ tone, title, items }) {
  if (!items.length) return null;
  const strong = tone === "strong";
  const color = strong ? STRONG_GREEN : GROWTH_AMBER;
  return (
    <div
      className="flex-1 min-w-[220px] flex flex-col gap-3 rounded-2xl border p-4"
      style={{
        borderColor: strong
          ? "rgba(141,213,124,0.28)"
          : "rgba(255,177,79,0.28)",
        background: strong ? "rgba(141,213,124,0.06)" : "rgba(255,177,79,0.06)"
      }}
    >
      <div className="flex items-center gap-2">
        <span
          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
          style={{ background: color }}
        />
        <p
          className="text-[11px] font-bold uppercase tracking-wide"
          style={{ color }}
        >
          {title}
        </p>
      </div>
      <div className="flex flex-col gap-3">
        {items.map((r, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white text-xs font-semibold">
                {r.dimension}
              </span>
              <span className="text-white/40 text-[10px] font-semibold flex-shrink-0">
                {r.score}
              </span>
            </div>
            <HoverPanel
              className="w-full"
              trigger={
                <div
                  className="w-full h-1 rounded-full overflow-hidden cursor-default"
                  style={{ background: TRACK }}
                >
                  <div
                    className="h-1 rounded-full"
                    style={{
                      width: `${((DIMENSION_SCORE_LEVELS[String(r.score || "").toLowerCase()] ?? 1) / 4) * 100}%`,
                      background: color
                    }}
                  />
                </div>
              }
            >
              {r.evidence && (
                <p className="text-white/70 text-[11px] leading-snug">
                  {r.evidence}
                </p>
              )}
            </HoverPanel>
            {r.evidence && (
              <p
                title={r.evidence}
                className="text-white/40 text-[11px] leading-snug"
              >
                {r.evidence}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StrongGrowthZones({ ratings }) {
  const list = (ratings || []).filter((r) => r?.dimension);
  if (!list.length) return null;
  const strong = list.filter((r) => isStrongDimension(r.score));
  const growth = list.filter((r) => !isStrongDimension(r.score));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Strong Zones &amp; Growth Areas
      </p>
      <div className="flex flex-col sm:flex-row gap-3">
        <ZoneCard tone="strong" title="Strong Zones" items={strong} />
        <ZoneCard tone="growth" title="Growth Areas" items={growth} />
      </div>
    </div>
  );
}

function RecruiterHighlights({ points }) {
  const list = (points || []).filter(Boolean);
  if (!list.length) return null;
  return (
    <div className="rounded-2xl border border-evolve-yellow/30 bg-evolve-yellow/[0.05] p-4 flex flex-col gap-3">
      <p className="text-evolve-yellow text-[11px] font-bold uppercase tracking-wide">
        For Recruiters — at a glance
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {list.map((pt, i) => (
          <div
            key={i}
            title={pt}
            className="flex items-center gap-2 rounded-xl border border-evolve-yellow/15 bg-black/15 px-3 py-2 min-w-0"
          >
            <span className="w-2 h-2 rounded-full bg-evolve-yellow flex-shrink-0" />
            <span className="text-white/85 text-xs font-semibold leading-snug">
              {pt}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// AI-extracted case studies with (when the source actually gave one) their
// own link — clickable proof, pulled straight from the resume/portfolio
// text instead of asked of the user.
function NotableWorks({ works }) {
  const list = (works || []).filter((w) => w?.title);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Project Blocks
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {list.map((w, i) => {
          const Tag = w.link ? "a" : "div";
          const tagProps = w.link
            ? {
                href: withScheme(w.link),
                target: "_blank",
                rel: "noopener noreferrer"
              }
            : {};
          return (
            <Tag
              key={i}
              {...tagProps}
              title={[w.title, w.client, w.summary].filter(Boolean).join(" - ")}
              className={`relative overflow-hidden flex flex-col justify-between rounded-xl border p-3 transition-colors ${
                i % 5 === 0 ? "col-span-2" : ""
              } ${
                w.link
                  ? "border-evolve-yellow/25 bg-evolve-yellow/[0.06] hover:border-evolve-yellow/60"
                  : "border-white/10 bg-white/[0.03]"
              }`}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <p className="text-white text-sm font-bold leading-tight">
                  {w.title}
                </p>
                {w.link && (
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="text-evolve-yellow/70 flex-shrink-0 mt-0.5"
                  >
                    <path
                      d="M7 17L17 7M7 7h10v10"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>
              {w.summary && (
                <p className="text-white/50 text-[11px] leading-snug mt-2">
                  {w.summary}
                </p>
              )}
              <div className="flex items-end justify-between gap-2 mt-3">
                <div className="min-w-0">
                  <span className="text-evolve-yellow/80 text-[10px] font-bold uppercase tracking-wide">
                    {w.client || "Self / Academic"}
                  </span>
                  <div className="grid grid-cols-3 gap-1 mt-2 w-20">
                    {[0, 1, 2].map((n) => (
                      <span
                        key={n}
                        className="h-1 rounded-full"
                        style={{
                          background:
                            n <= (w.link ? 2 : 1)
                              ? YELLOW
                              : "rgba(255,255,255,0.12)"
                        }}
                      />
                    ))}
                  </div>
                </div>
                <span className="text-white/25 text-2xl font-black leading-none">
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}

// Quotes pulled verbatim from the resume/portfolio (references section,
// a client quote embedded in a case study, a pasted-in recommendation) —
// only rendered when the analysis actually found one, never fabricated.
function Testimonials({ items }) {
  const list = (items || []).filter((t) => t?.quote);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-3 pt-5 border-t border-white/10">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Testimonials
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
        {list.map((t, i) => (
          <div
            key={i}
            className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3"
          >
            <p className="text-white/80 text-sm leading-snug break-words">
              &ldquo;{t.quote}&rdquo;
            </p>
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                {(t.author || "?")[0].toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="text-white text-xs font-semibold truncate">
                  {t.author || "Anonymous"}
                </p>
                {(t.role || t.source) && (
                  <p className="text-white/40 text-[11px] truncate">
                    {[t.role, t.source].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CareerJourney({ journey }) {
  if (!journey?.length) return null;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {journey.map((stage, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-[#373737] text-white/60">
            {stage}
          </span>
          {i < journey.length - 1 && (
            <span className="text-white/30 text-xs">→</span>
          )}
        </div>
      ))}
    </div>
  );
}

// small circular icon buttons for portfolio / resume / each social link —
// what makes the shared AI profile a one-stop hub instead of just a summary.
// design-craft skill tags (logo design, illustration, motion, etc.) — the
// thing that used to be buried inside a gap/strength sentence and never
// surfaced anywhere on its own. Read straight off profile.skills.
const SKILL_LEVEL_DOTS = { Core: 3, Practiced: 2, Exposure: 1 };

function SkillChips({ skills }) {
  const list = (skills || []).filter((s) => s?.skill);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Design Skills
      </p>
      <div className="flex flex-wrap gap-2">
        {list.map((s, i) => (
          <div
            key={i}
            title={s.evidence}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] pl-3 pr-2.5 py-1.5"
          >
            <span className="text-white text-xs font-semibold">{s.skill}</span>
            <span className="flex items-center gap-0.5">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{
                    background:
                      n <= (SKILL_LEVEL_DOTS[s.level] || 1) ? YELLOW : TRACK
                  }}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RoleFitMap({ role, business, clarity }) {
  const businessLevel = levelOf(business?.score);
  const clarityLevel = levelOf(clarity?.score);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-white/40 text-[11px] uppercase tracking-wide">
          Role Fit Snapshot
        </p>
        <Tag>{role?.primary}</Tag>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-evolve-yellow/20 bg-evolve-yellow/[0.06] p-3">
          <p className="text-white/35 text-[10px] uppercase tracking-wide">
            Primary
          </p>
          <p className="text-white text-sm font-bold leading-tight mt-1">
            {role?.primary || "Role unclear"}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/10 p-3">
          <p className="text-white/35 text-[10px] uppercase tracking-wide">
            Secondary
          </p>
          <p className="text-white/70 text-sm font-bold leading-tight mt-1">
            {role?.secondary || "Not split"}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <SignalMetric
          label="Business framing"
          value={businessLevel}
          evidence={business?.key_points}
        />
        <SignalMetric
          label="Case-study clarity"
          value={clarityLevel}
          tone={STRONG_GREEN}
          evidence={clarity?.key_points}
        />
      </div>
    </div>
  );
}

function ProofDepthPanel({ links, projects, validated, tools }) {
  const projectList = (projects || []).filter((w) => w?.title);
  const linkedProjects = projectList.filter((w) => w.link).length;
  const clientProjects = projectList.filter((w) => w.client).length;
  const linkCount = mergeLinks([], linksObjectToArray(links)).length;
  const checks = [
    {
      label: "Named projects",
      active: projectList.length > 0,
      value: projectList.length
    },
    {
      label: "Project links",
      active: linkedProjects > 0,
      value: linkedProjects
    },
    {
      label: "Client proof",
      active: (validated || 0) > 0 || clientProjects > 0,
      value: validated || clientProjects
    },
    {
      label: "Tools found",
      active: (tools || []).length > 0,
      value: (tools || []).length
    },
    { label: "Contact links", active: linkCount > 0, value: linkCount }
  ];
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Recruiter Evidence
      </p>
      <div className="flex flex-col gap-2">
        {checks.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-white/10 bg-black/10 px-3 py-2 flex items-center gap-3"
          >
            <span
              className="w-7 h-7 rounded-full border flex items-center justify-center text-xs font-bold flex-shrink-0"
              style={{
                borderColor: item.active
                  ? `${YELLOW}88`
                  : "rgba(255,255,255,0.12)",
                background: item.active
                  ? "rgba(255,208,7,0.12)"
                  : "rgba(255,255,255,0.03)",
                color: item.active ? YELLOW : "rgba(255,255,255,0.35)"
              }}
            >
              {item.value}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-white/75 text-xs font-semibold">
                {item.label}
              </p>
              <div
                className="h-1 rounded-full mt-1.5 overflow-hidden"
                style={{ background: TRACK }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, (item.value / 5) * 100)}%`,
                    background: item.active ? YELLOW : "rgba(255,255,255,0.15)"
                  }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function InterviewFocus({ ratings, traits }) {
  const growth = (ratings || [])
    .filter((r) => r?.dimension && !isStrongDimension(r.score))
    .slice(0, 3);
  const extremes = (traits || [])
    .filter((t) => t?.left_label && t?.right_label)
    .slice(0, 2);
  if (!growth.length && !extremes.length) return null;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Interview Focus
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {growth.map((r, i) => (
          <div
            key={`g-${i}`}
            className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-3"
          >
            <p className="text-amber-200/90 text-xs font-bold">{r.dimension}</p>
            {r.evidence && (
              <p className="text-white/50 text-[11px] leading-snug mt-1">
                {r.evidence}
              </p>
            )}
          </div>
        ))}
        {extremes.map((t, i) => {
          const left = (t.score || 3) <= 3;
          return (
            <div
              key={`t-${i}`}
              className="rounded-xl border border-white/10 bg-black/10 p-3"
            >
              <p className="text-white/70 text-xs font-bold">
                {left ? t.left_label : t.right_label}
              </p>
              <p className="text-white/40 text-[11px] leading-snug mt-1">
                {t.evidence}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// bipolar sliders for the tensions a review sentence usually smuggles in
// ("focuses on visuals without showing research") — placed as an evidenced
// score between two labeled poles instead of left as a sentence to parse.
function PersonaTraitBar({ trait }) {
  if (!trait?.left_label || !trait?.right_label) return null;
  const score = Math.min(5, Math.max(1, trait.score || 3));
  const pct = ((score - 1) / 4) * 100;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
        <span className={score <= 2 ? "text-evolve-yellow" : "text-white/40"}>
          {trait.left_label}
        </span>
        <span className={score >= 4 ? "text-evolve-yellow" : "text-white/40"}>
          {trait.right_label}
        </span>
      </div>
      <div
        className="relative w-full h-1.5 rounded-full"
        style={{ background: TRACK }}
      >
        <div
          className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full transition-[left] duration-500"
          style={{ left: `calc(${pct}% - 7px)`, background: YELLOW }}
        />
      </div>
      {trait.evidence && (
        <p
          title={trait.evidence}
          className="text-white/40 text-[11px] leading-snug"
        >
          {trait.evidence}
        </p>
      )}
    </div>
  );
}

function PersonaTraits({ traits }) {
  const list = (traits || []).filter((t) => t?.left_label && t?.right_label);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        How They Work
      </p>
      <div className="flex flex-col gap-4">
        {list.map((t, i) => (
          <PersonaTraitBar key={i} trait={t} />
        ))}
      </div>
    </div>
  );
}

function withScheme(url) {
  return /^(https?:|mailto:)/.test(url) ? url : `https://${url}`;
}

// the AI extracts these straight out of the resume/portfolio text (see
// `links` in analyze-profile-data's schema) — turned into the same
// {platform, url} shape as the user's manually-added social_links so both
// sources render through one merged, deduped list below.
function linksObjectToArray(links) {
  if (!links) return [];
  const out = [];
  if (links.linkedin) out.push({ platform: "linkedin", url: links.linkedin });
  if (links.github) out.push({ platform: "github", url: links.github });
  if (links.behance) out.push({ platform: "behance", url: links.behance });
  if (links.dribbble) out.push({ platform: "dribbble", url: links.dribbble });
  if (links.personal_website)
    out.push({ platform: "website", url: links.personal_website });
  if (links.email)
    out.push({ platform: "email", url: `mailto:${links.email}` });
  for (const o of links.other || []) {
    if (o?.url) out.push({ platform: o.platform || "link", url: o.url });
  }
  return out;
}

function mergeLinks(manual, extracted) {
  const seen = new Set();
  const merged = [];
  for (const l of [...(manual || []), ...extracted]) {
    if (!l?.url) continue;
    const key = l.url.trim().toLowerCase().replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(l);
  }
  return merged;
}

const PLATFORM_LABELS = {
  linkedin: "LinkedIn",
  github: "GitHub",
  behance: "Behance",
  dribbble: "Dribbble",
  website: "Website",
  email: "Email",
  youtube: "YouTube",
  instagram: "Instagram",
  twitter: "X / Twitter",
  x: "X / Twitter",
  "x / twitter": "X / Twitter",
  medium: "Medium",
  notion: "Notion"
};

function prettyPlatform(p) {
  if (!p) return "Link";
  const known = PLATFORM_LABELS[p.toLowerCase().trim()];
  if (known) return known;
  return p.replace(/\b\w/g, (c) => c.toUpperCase());
}

// text-labeled (not a bare initial) so every extracted link is legible on
// sight — a single ambiguous letter reads as "did this even extract?".
function SocialLinkPill({ platform, url }) {
  if (!url) return null;
  return (
    <a data-cta={`${ctaArea()}_profile_social_link`}
      href={withScheme(url)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] pl-2.5 pr-3 py-1.5 text-white/70 text-[11px] font-semibold hover:text-evolve-yellow hover:border-evolve-yellow/40 transition-colors flex-shrink-0"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-evolve-yellow/70 flex-shrink-0" />
      {prettyPlatform(platform)}
    </a>
  );
}

function LinkPill({ href, label, children }) {
  if (!href) return null;
  return (
    <a data-cta={`${ctaArea()}_profile_link_${ctaSlug(label)}`}
      href={withScheme(href)}
      target="_blank"
      rel="noopener noreferrer"
      title={label}
      className="w-8 h-8 rounded-full bg-white/[0.04] border border-white/10 flex items-center justify-center text-white/60 hover:text-evolve-yellow hover:border-evolve-yellow/40 text-[11px] font-bold flex-shrink-0 transition-colors"
    >
      {children}
    </a>
  );
}

function ProfileLinksRow({
  portfolioLink,
  portfolioFileUrl,
  resumeLink,
  resumeFileUrl,
  socialLinks,
  extractedLinks
}) {
  const portfolio = portfolioLink || portfolioFileUrl;
  const resume = resumeLink || resumeFileUrl;
  const links = mergeLinks(socialLinks, linksObjectToArray(extractedLinks));
  if (!portfolio && !resume && !links.length) return null;
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {portfolio && (
        <LinkPill href={portfolio} label="Portfolio">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
            <rect
              x="3"
              y="7"
              width="18"
              height="13"
              rx="2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
        </LinkPill>
      )}
      {resume && (
        <LinkPill href={resume} label="Resume">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
            <path
              d="M7 3h7l5 5v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M9 13h6M9 17h6"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </LinkPill>
      )}
      {links.map((l, i) => (
        <SocialLinkPill key={i} platform={l.platform} url={l.url} />
      ))}
    </div>
  );
}

// The owner's saved portfolio + resume, as labelled pills at the right of
// the My Profile identity header (icon-only on small screens). `dark` is for
// the gold "evolve verified" card, where light-on-dark pills would vanish.
function ProfileSourceLinks({ portfolio, resume, dark }) {
  if (!portfolio && !resume) return null;
  const pill = `flex items-center gap-1.5 rounded-full border text-xs font-bold px-2.5 sm:px-3.5 py-2 transition-colors ${
    dark
      ? "border-[#1a1a1a]/25 text-[#1a1a1a] bg-white/30 hover:bg-white/50"
      : "border-white/10 bg-white/[0.04] text-white/70 hover:text-evolve-yellow hover:border-evolve-yellow/40"
  }`;
  return (
    <div className="relative ml-auto flex items-center gap-2 flex-shrink-0">
      {portfolio && (
        <a data-cta={`${ctaArea()}_profile_portfolio`} href={withScheme(portfolio)} target="_blank" rel="noopener noreferrer" title="Portfolio" className={pill}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          <span className="hidden sm:inline">Portfolio</span>
        </a>
      )}
      {resume && (
        <a data-cta={`${ctaArea()}_profile_resume`} href={withScheme(resume)} target="_blank" rel="noopener noreferrer" title="Resume" className={pill}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path d="M7 3h7l5 5v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M9 13h6M9 17h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span className="hidden sm:inline">Resume</span>
        </a>
      )}
    </div>
  );
}

// precise experience — replaces the old 8-bucket range strip. Accepts a
// numeric work_experience from newly-built profiles, and falls back to a
// best-effort midpoint parse of the old bucket strings ("2-5", "15+", "<1")
// so already-saved profiles still render something reasonable until the
// person rebuilds their AI profile.
function parseExperienceYears(work_experience) {
  if (work_experience == null || work_experience === "") return null;
  if (typeof work_experience === "number" && Number.isFinite(work_experience)) {
    return Math.max(0, work_experience);
  }
  const raw = String(work_experience).trim();
  const asNumber = Number(raw);
  if (raw !== "" && Number.isFinite(asNumber)) return Math.max(0, asNumber);
  const lower = raw.toLowerCase();
  if (lower === "starting") return 0;
  if (lower === "<1") return 0.5;
  if (lower === "15+" || lower === "over 20") return 15;
  const rangeMatch = lower.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (rangeMatch) {
    return (parseFloat(rangeMatch[1]) + parseFloat(rangeMatch[2])) / 2;
  }
  return null;
}

function fmtExperienceLabel(years) {
  if (years == null) return "—";
  if (years <= 0) return "Just starting";
  if (years < 1) return "<1 yr";
  const rounded = Math.round(years * 2) / 2;
  const trimmed = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1);
  return `${trimmed} yr${rounded === 1 ? "" : "s"}`;
}

const EXPERIENCE_GAUGE_MAX = 15;
const EXPERIENCE_GAUGE_TICKS = [0, 5, 10, 15];

function ExperienceGauge({ years }) {
  if (years == null) return null;
  const capped = Math.min(years, EXPERIENCE_GAUGE_MAX);
  const pct = (capped / EXPERIENCE_GAUGE_MAX) * 100;
  const label = fmtExperienceLabel(years);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-white/40 text-[11px] uppercase tracking-wide">
          Experience
        </p>
        <span className="text-evolve-yellow text-xs font-bold">{label}</span>
      </div>
      <HoverPanel
        className="w-full"
        trigger={
          <div
            className="relative w-full h-2 rounded-full cursor-default"
            style={{ background: TRACK }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${pct}%`,
                background: `linear-gradient(90deg, ${YELLOW}55, ${YELLOW})`
              }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 transition-[left] duration-500"
              style={{
                left: `calc(${pct}% - 6px)`,
                background: YELLOW,
                borderColor: "#18181b"
              }}
            />
          </div>
        }
      >
        <p className="text-white/70 text-[11px] leading-snug">
          {years > EXPERIENCE_GAUGE_MAX
            ? `${label} — shown capped at ${EXPERIENCE_GAUGE_MAX}+ on this scale.`
            : `Exactly ${label} of professional experience.`}
        </p>
      </HoverPanel>
      <div className="flex justify-between">
        {EXPERIENCE_GAUGE_TICKS.map((t) => (
          <span key={t} className="text-white/30 text-[9px]">
            {t === EXPERIENCE_GAUGE_MAX ? `${t}+` : t}
          </span>
        ))}
      </div>
    </div>
  );
}

// the same five growth axes used by computeSkillAxes/Signal Meters, reused
// here so the year-by-year chart and the snapshot meters read as one system.
const GROWTH_AXES = [
  { key: "business", label: "Business", color: STRONG_GREEN },
  { key: "clarity", label: "Clarity", color: YELLOW },
  { key: "leadership", label: "Leadership", color: LEADERSHIP_BLUE },
  { key: "learning", label: "Learning", color: GROWTH_AMBER },
  { key: "community", label: "Community", color: COMMUNITY_PURPLE }
];

function CareerPointTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const entry = payload[0].payload;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0d0d0f] p-3 shadow-xl max-w-[240px]">
      <p className="text-white text-xs font-bold mb-1">
        Year {entry.year_index}
        {entry.calendar_year ? ` · ${entry.calendar_year}` : ""}
      </p>
      {entry.title && (
        <p className="text-white/50 text-[11px] mb-1.5">{entry.title}</p>
      )}
      <div className="flex flex-col gap-1 mb-1.5">
        {GROWTH_AXES.map((a) => (
          <div key={a.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-white/60 text-[11px]">
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ background: a.color }}
              />
              {a.label}
            </span>
            <span className="text-white text-[11px] font-bold">
              {entry[a.key]}/3
            </span>
          </div>
        ))}
      </div>
      {entry.highlight && (
        <p className="text-evolve-yellow text-[11px] leading-snug border-t border-white/10 pt-1.5">
          {entry.highlight}
        </p>
      )}
    </div>
  );
}

// year-by-year growth reconstructed by the model from dated resume history
// (see career_timeline in analyze-profile-data) — lets someone spot exactly
// where an inflection point happened (e.g. leadership taking off in year 2)
// and, on hover, read the concrete driver instead of guessing at it.
function CareerGrowthChart({ timeline }) {
  const list = (timeline || []).filter((t) => t?.year_index != null);
  if (list.length < 2) return null;
  const sorted = [...list].sort((a, b) => a.year_index - b.year_index);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Career Growth
      </p>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={sorted}
            margin={{ top: 8, right: 12, bottom: 0, left: -20 }}
          >
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis
              dataKey="year_index"
              tickFormatter={(v) => `Y${v}`}
              tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis domain={[0, 3]} hide />
            <Tooltip content={<CareerPointTooltip />} />
            {GROWTH_AXES.map((a) => (
              <Line
                key={a.key}
                type="monotone"
                dataKey={a.key}
                stroke={a.color}
                strokeWidth={2}
                dot={{ r: 3, fill: a.color, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-3">
        {GROWTH_AXES.map((a) => (
          <span
            key={a.key}
            className="flex items-center gap-1.5 text-white/50 text-[11px]"
          >
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ background: a.color }}
            />
            {a.label}
          </span>
        ))}
      </div>
    </div>
  );
}

const TRAJECTORY_DIMENSION_COLOR = {
  Business: STRONG_GREEN,
  Clarity: YELLOW,
  Leadership: LEADERSHIP_BLUE,
  Learning: GROWTH_AMBER,
  Community: COMMUNITY_PURPLE
};

// forward-looking read of where the trend in career_timeline/dimension_ratings
// is heading — building blocks matching NotableWorks' Project Blocks
// language, not a paragraph of career advice.
function CareerTrajectory({ trajectory }) {
  const roles = (trajectory?.projected_roles || []).filter((r) => r?.role);
  if (!roles.length) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">
        Career Trajectory — Next 5 Years
      </p>
      {trajectory.trend_summary && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-3.5 flex items-center gap-3">
          <span className="w-2 h-10 rounded-full bg-evolve-yellow flex-shrink-0" />
          <p className="text-white/75 text-sm leading-snug">
            {trajectory.trend_summary}
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {roles.map((r, i) => {
          const color = TRAJECTORY_DIMENSION_COLOR[r.fit_dimension] || YELLOW;
          return (
            <div
              key={i}
              title={r.rationale}
              className="relative overflow-hidden flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <p className="text-white text-sm font-bold leading-tight">
                  {r.role}
                </p>
                <span className="text-white/25 text-lg font-black leading-none flex-shrink-0">
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>
              {r.rationale && (
                <p className="text-white/50 text-[11px] leading-snug mt-2">
                  {r.rationale}
                </p>
              )}
              {r.fit_dimension && (
                <span
                  className="mt-3 self-start text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-full"
                  style={{
                    color,
                    background: `${color}22`,
                    border: `1px solid ${color}55`
                  }}
                >
                  {r.fit_dimension}-driven
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// A titled block inside AIProfileReveal's parent box, separated from the
// one above it by a horizontal rule.
// One fold of the "evolve profile" card — uppercase grey label + a hairline
// between folds, matching the reference's .jc-section-label / .jc-hr.
// ── Facts sections: work, education, projects, clients, certifications ──
// Straight from profile.facts (extract-profile-facts, with the Evolve team's
// checks applied) — plain, evidenced facts, not the AI's retelling. A team
// correction/addition is plain text (`corrected` / `added`).
const WORK_KIND = {
  full_time: "Full-time",
  internship: "Internship",
  freelance: "Freelance",
  part_time: "Part-time"
};
const factText = (x) => x?.corrected || x?.added || "";
const span = (a, b) => [a, b].filter(Boolean).join(" – ");

function FactRow({ title, sub, meta, note, href }) {
  const Tag = href ? "a" : "div";
  return (
    <Tag
      {...(href
        ? { href: withScheme(href), target: "_blank", rel: "noopener noreferrer" }
        : {})}
      className={`min-w-0 flex items-start justify-between gap-3 rounded-xl border px-3 py-2.5 ${
        href
          ? "border-evolve-yellow/25 bg-evolve-yellow/[0.05] hover:border-evolve-yellow/60"
          : "border-white/10 bg-white/[0.02]"
      }`}
    >
      <div className="min-w-0">
        <p className="text-white text-sm font-semibold leading-tight break-words">
          {title}
        </p>
        {sub && (
          <p className="text-white/55 text-xs mt-0.5 break-words">{sub}</p>
        )}
        {note && (
          <p className="text-white/40 text-[11px] leading-snug mt-1 break-words">
            {note}
          </p>
        )}
      </div>
      {meta && (
        <span className="text-white/40 text-[11px] whitespace-nowrap flex-shrink-0 mt-0.5">
          {meta}
        </span>
      )}
    </Tag>
  );
}

// The spiral timeline built from the same work + education facts shown in the
// lists above, so the two always agree (the AI's own career_timeline guessed
// fewer entries). One stop per role / degree, at its start date. Undated items
// are left out; if nothing has a date, the AI's timeline is used instead.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function factDate(text) {
  const s = String(text || "").toLowerCase();
  const y = s.match(/(19|20)\d{2}/);
  if (!y) return null;
  const m = MONTHS.findIndex((mo) => s.includes(mo));
  return { year: Number(y[0]), month: m < 0 ? 0 : m };
}
function timelineFromFacts(facts) {
  if (!facts) return [];
  const items = [];
  const push = (kind, x, title) => {
    const d = factDate(factText(x) || x.start) || factDate(x.end);
    if (d && title) items.push({ ...d, kind, title });
  };
  (facts.work || []).forEach((w) =>
    push(
      "Work Experience",
      w,
      factText(w) ||
        [w.title, w.organisation && w.organisation !== "Freelance" ? w.organisation : "", WORK_KIND[w.kind] && w.kind !== "full_time" ? `(${WORK_KIND[w.kind]})` : ""]
          .filter(Boolean)
          .join(" · ")
          .replace(" · (", " (")
    )
  );
  (facts.education || []).forEach((e) =>
    push("Academics", e, factText(e) || [e.qualification, e.institution].filter(Boolean).join(" · "))
  );
  items.sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
  return items.map((it, i) => ({
    year_index: i + 1,
    calendar_year: String(it.year),
    title: it.title,
    category: it.kind
  }));
}

function FactsSections({ facts }) {
  if (!facts) return null;
  const list = (k) => (Array.isArray(facts[k]) ? facts[k] : []);
  const work = list("work");
  const education = list("education");
  const projects = list("projects");
  const clients = list("clients");
  const certs = list("certifications");
  const exp = facts.experience;
  const years = exp
    ? [
        exp.full_time_years ? `${exp.full_time_years} yrs full-time` : "",
        exp.internship_years ? `${exp.internship_years} yrs internship` : "",
        exp.freelance_years ? `${exp.freelance_years} yrs freelance` : ""
      ].filter(Boolean)
    : [];

  return (
    <>
      {(facts.personal_statement || facts.location || years.length > 0) && (
        <ProfileSection title="About">
          <div className="flex items-start gap-3">
            {facts.photo && (
              <img
                src={facts.photo}
                alt=""
                className="w-14 h-14 rounded-full object-cover border border-white/10 flex-shrink-0"
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            )}
            <div className="min-w-0 flex flex-col gap-2">
              {facts.personal_statement && (
                <p className="text-white/75 text-sm leading-snug break-words">
                  {facts.personal_statement.length > 420
                    ? `${facts.personal_statement.slice(0, 420)}…`
                    : facts.personal_statement}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {[facts.location, ...years].filter(Boolean).map((t, i) => (
                  <span
                    key={i}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-[#373737] text-white/60"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </ProfileSection>
      )}

      {work.length > 0 && (
        <ProfileSection title="Work experience">
          <div className="flex flex-col gap-2">
            {work.map((w, i) =>
              factText(w) ? (
                <FactRow key={i} title={factText(w)} />
              ) : (
                <FactRow
                  key={i}
                  title={w.title || "Role"}
                  sub={[w.organisation, WORK_KIND[w.kind]].filter(Boolean).join(" · ")}
                  meta={span(w.start, w.end)}
                  note={w.summary}
                />
              )
            )}
          </div>
        </ProfileSection>
      )}

      {education.length > 0 && (
        <ProfileSection title="Education">
          <div className="flex flex-col gap-2">
            {education.map((e, i) =>
              factText(e) ? (
                <FactRow key={i} title={factText(e)} />
              ) : (
                <FactRow
                  key={i}
                  title={[e.qualification, e.field].filter(Boolean).join(", ") || "Study"}
                  sub={e.institution}
                  meta={span(e.start, e.end)}
                />
              )
            )}
          </div>
        </ProfileSection>
      )}

      {projects.length > 0 && (
        <ProfileSection title={`Projects (${projects.length})`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {projects.slice(0, 12).map((p, i) =>
              factText(p) ? (
                <FactRow key={i} title={factText(p)} />
              ) : (
                <FactRow
                  key={i}
                  title={p.name || "Project"}
                  sub={p.project}
                  meta={
                    { client: "Client", employer: "At work", academic_brief: "Academic", personal_concept: "Concept" }[
                      p.relationship
                    ]
                  }
                  href={p.url || null}
                />
              )
            )}
          </div>
        </ProfileSection>
      )}

      {(clients.length > 0 || certs.length > 0) && (
        <ProfileSection title="">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {clients.length > 0 && (
              <div className="flex flex-col gap-2 min-w-0">
                <p className="text-[#6f6f72] text-[11px] font-bold uppercase tracking-[0.08em] ml-0.5">
                  Clients &amp; organisations
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {clients.map((c, i) => (
                    <span
                      key={i}
                      title={c.project || ""}
                      className="text-xs font-semibold px-2.5 py-1 rounded-full border border-evolve-yellow/25 text-white/80"
                    >
                      {factText(c) || c.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {certs.length > 0 && (
              <div className="flex flex-col gap-2 min-w-0">
                <p className="text-[#6f6f72] text-[11px] font-bold uppercase tracking-[0.08em] ml-0.5">
                  Certifications &amp; awards
                </p>
                <div className="flex flex-col gap-1.5">
                  {certs.map((c, i) => (
                    <p key={i} className="text-white/75 text-xs break-words">
                      {factText(c) ||
                        [c.name, c.issuer, c.year].filter(Boolean).join(" · ")}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </ProfileSection>
      )}
    </>
  );
}

function ProfileSection({ title, first, children }) {
  return (
    <div
      className={`flex flex-col ${
        first ? "pt-[18px] pb-5" : "pt-5 pb-5 border-t border-white/[0.08]"
      } last:pb-0`}
    >
      {title && (
        <h3 className="text-[#6f6f72] text-[11px] font-bold uppercase tracking-[0.08em] mb-3 ml-0.5">
          {title}
        </h3>
      )}
      {children}
    </div>
  );
}

export function AIProfileReveal({
  profile,
  portfolioLink,
  portfolioFileUrl,
  resumeLink,
  resumeFileUrl,
  socialLinks,
  onUpdate
}) {
  if (!profile) return null;
  const {
    nameFromProfile,
    role,
    skills,
    technical_skills,
    soft_skills,
    interpersonal_skills,
    skill_profile,
    competency_matrix,
    persona_traits,
    niche,
    domain,
    sector,
    stage,
    work_experience,
    team_work_proficiency,
    understanding_of_business,
    foundational_clarity,
    learning,
    contributing_back,
    tool_proficiency,
    ai_proficiency,
    real_work_validation,
    career_switching,
    location,
    work_preference,
    salary_expectations,
    links,
    summary,
    recruiter_highlights,
    notable_works,
    testimonials,
    dimension_ratings,
    career_timeline,
    career_trajectory
  } = profile;

  const displayTools = inferToolRowsFromProfile(profile);
  const axes = computeSkillAxes(profile);

  const competencyAxes = competency_matrix?.length
    ? competency_matrix
    : deriveCompetencyMatrix(profile, axes);
  const skillCategories = skill_profile?.length
    ? skill_profile
    : deriveSkillProfile(profile);
  const technicalSkills = technical_skills?.length
    ? technical_skills
    : skills?.map((s) => s?.skill).filter(Boolean) || [];
  const factsTimeline = timelineFromFacts(profile.facts);
  const timelineEntries = (factsTimeline.length ? factsTimeline : career_timeline || []).map((e) => ({
    ...e,
    category: e.category || "Work Experience"
  }));

  return (
    // One parent box for every infographic (desktop) — no per-matrix cards,
    // just horizontal rules between sections. On mobile the box border and
    // padding drop away so the content runs the full width of the cards
    // above it.
    <div className="flex flex-col rounded-[18px] border border-white/[0.08] bg-[#1c1c1e] px-4 pt-1.5 pb-4 md:px-6 md:pb-6">
      {/* The header block (stage/niche/domain/sector tags, profile links,
          experience/verified-projects/tools stat tiles, location/preference
          fact strip, the one-line summary) and the yellow→green top accent
          were dropped per product decision — the profile now opens straight
          on the competency matrix. Tag/ProfileLinksRow/StatTile/FactStrip
          are kept in this file, unused. */}

      {/* Simplified per product decision — the AI profile was showing too
          much (signal meters, role-fit/proof-depth panels, strong/growth
          zones, recruiter highlights, persona traits, interview focus,
          notable works, experience gauge, tool bar chart, the full
          signal-evidence grid, a duplicate fact grid, "real work
          validation"/signal score). Kept: header, quick stats, facts, the
          competency matrix, skill profile donut, skill chip groups, the
          spiral timeline, testimonials (when the source has any), career
          trajectory, and the summary line. None of what's listed below is
          deleted, just not rendered — see below. (SkillRadarChart/
          SkillChips/CareerGrowthChart were the pre-redesign competency/
          skills/timeline components — replaced by CompetencyMatrix/
          SkillDonut+SkillChipGroups/SpiralTimeline in
          ./profile/ProfileInfographics, each with a click-to-open right
          side detail panel; the old ones are kept below, unused, for the
          same reason as everything else in this block.)
      <SignalMeterGrid profile={profile} axes={axes} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <RoleFitMap role={role} business={understanding_of_business} clarity={foundational_clarity} />
        <ProofDepthPanel links={links} projects={notable_works} validated={real_work_validation?.validated_count} tools={displayTools} />
      </div>
      <StrongGrowthZones ratings={dimension_ratings} />
      <RecruiterHighlights points={recruiter_highlights} />
      <PersonaTraits traits={persona_traits} />
      <InterviewFocus ratings={dimension_ratings} traits={persona_traits} />
      <NotableWorks works={notable_works} />
      <ExperienceGauge years={experienceYears} />
      <ToolBarChart tools={displayTools} />
      <SignalEvidence ... /> (x5) + CareerJourney
      */}

      <div className="flex items-center justify-between gap-2.5 pt-2.5">
        <h2 className="text-white font-bricolage font-extrabold text-base">evolve profile</h2>
        {onUpdate && (
          <div className="relative group">
            <button data-cta="app_profile_update_profile"
              type="button"
              onClick={onUpdate}
              aria-label="Update profile"
              className="w-8 h-8 rounded-full border border-white/[0.14] text-[#9a9a9a] hover:text-white active:bg-[#232325] flex items-center justify-center transition-colors"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <path
                  d="M21 12a9 9 0 11-2.6-6.3M21 4v5h-5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <span className="pointer-events-none absolute right-0 top-full mt-2 whitespace-nowrap rounded-lg border border-white/10 bg-[#1c1c1f] px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity z-10">
              Update profile
            </span>
          </div>
        )}
      </div>

      <ProfileSection title="Competency matrix" first>
        <CompetencyMatrix axes={competencyAxes} />
      </ProfileSection>

      <ProfileSection title="Skill profile">
        <SkillDonut categories={skillCategories} centerLabel={niche || domain} />
      </ProfileSection>

      {(technicalSkills.length > 0 ||
        soft_skills?.length > 0 ||
        interpersonal_skills?.length > 0) && (
        <ProfileSection title="">
          <SkillChipGroups
            technical={technicalSkills}
            soft={soft_skills}
            interpersonal={interpersonal_skills}
          />
        </ProfileSection>
      )}

      <FactsSections facts={profile.facts} />

      {timelineEntries.length > 0 && (
        <ProfileSection title="Timeline">
          <SpiralTimeline entries={timelineEntries} />
        </ProfileSection>
      )}

      {career_trajectory?.projected_roles?.length > 0 && (
        <ProfileSection>
          <CareerTrajectory trajectory={career_trajectory} />
        </ProfileSection>
      )}
      <Testimonials items={testimonials} />
    </div>
  );
}

const PROFILE_BUILD_MESSAGES = [
  "reading your resume and portfolio...",
  "finding your projects...",
  "building your timeline...",
  "plotting your strengths..."
];

// Three buckets on the card, each summing the raw tracked counts:
// events = webinars + AMAs, learning = quizzes + resources.
const PARTICIPATION_CATEGORIES = [
  { label: "events", keys: ["webinars", "amas"] },
  { label: "community activity", keys: ["community"] },
  { label: "learning", keys: ["quizzes", "resources"] }
];

function ParticipationTile({ label, value }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 min-w-0">
      <span
        className="font-bricolage font-extrabold text-xl leading-tight"
        style={{ color: value ? "#FFFFFF" : "#6f6f72" }}
      >
        {value}
      </span>
      <span className="text-[#9a9a9a] text-[11px] font-semibold leading-tight">
        {label}
      </span>
    </div>
  );
}

// "Mapping your journey" — full-screen while the AI profile builds, ported
// from the reference's journey-processing state: a ghost pentagon whose
// shape draws itself in, the cycling status line, and a pink→purple bar.
// The real build takes anywhere from a few seconds to a minute, so the bar
// eases toward 92% on its own and only fills once the build returns.
const BUILD_RINGS = [29, 58, 87, 116, 145];
function pentagon(r) {
  return Array.from({ length: 5 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return `${(200 + r * Math.cos(a)).toFixed(1)},${(200 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" L ");
}

function ProfileBuildingScreen({ status }) {
  const [progress, setProgress] = useState(8);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const t0 = Date.now();
    const tick = setInterval(() => {
      const secs = (Date.now() - t0) / 1000;
      setProgress(8 + 84 * (1 - Math.exp(-secs / 12)));
    }, 350);
    const draw = setTimeout(() => setDrawn(true), 1400);
    return () => {
      clearInterval(tick);
      clearTimeout(draw);
    };
  }, []);

  // mobile: takes over the whole screen, like the reference. desktop: the
  // same content in a centred modal over the dimmed page.
  return (
    <div
      className="fixed inset-0 z-[80] flex md:items-center md:justify-center bg-[#161616] md:bg-black/60"
      role="status"
      aria-live="polite"
    >
      <div className="w-full flex flex-col items-center text-center px-7 pt-20 pb-10 md:w-[420px] md:rounded-3xl md:border md:border-white/[0.14] md:bg-[#1c1c1e] md:px-8 md:pt-10 md:pb-9 md:shadow-[0_30px_80px_rgba(0,0,0,0.6)]">
      <div className="w-full flex justify-center" style={{ opacity: 0.85 }}>
        <svg viewBox="0 0 400 400" className="w-[86%] max-w-[320px] md:max-w-[220px] h-auto overflow-visible">
          <defs>
            <linearGradient id="buildFillGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#DF0586" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#A35BFB" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          {BUILD_RINGS.map((r) => (
            <path key={r} d={`M ${pentagon(r)} Z`} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          ))}
          {Array.from({ length: 5 }, (_, i) => {
            const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
            return (
              <line key={i} x1="200" y1="200" x2={200 + 145 * Math.cos(a)} y2={200 + 145 * Math.sin(a)} stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
            );
          })}
          <path
            d="M 200.0,113.0 L 332.4,157.0 L 273.3,300.9 L 169.3,242.2 L 161.4,187.5 Z"
            fill="url(#buildFillGrad)"
            stroke="#FFD007"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeDasharray="700"
            style={{
              strokeDashoffset: drawn ? 0 : 700,
              fillOpacity: drawn ? 1 : 0,
              transition: "stroke-dashoffset 1.1s ease, fill-opacity 1.1s ease"
            }}
          />
        </svg>
      </div>
      <p className="font-bricolage font-bold text-lg text-white mt-7 mb-2">Mapping your journey</p>
      <p className="text-[13px] h-[18px]" style={{ color: "#9a9a9a" }}>
        {status || PROFILE_BUILD_MESSAGES[0]}
      </p>
      <div className="w-full max-w-[240px] h-1 rounded mt-[22px] overflow-hidden" style={{ background: "#232325" }}>
        <div
          className="h-full rounded"
          style={{
            width: `${progress}%`,
            background: "linear-gradient(90deg, #DF0586, #A35BFB)",
            transition: "width 0.35s ease"
          }}
        />
      </div>
      </div>
    </div>
  );
}

function GhostRadarIllustration() {
  return (
    <svg
      width="88"
      height="88"
      viewBox="0 0 100 100"
      fill="none"
      className="opacity-50"
    >
      <polygon
        points="50,8 90,38 75,88 25,88 10,38"
        stroke="#FFD007"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <polygon
        points="50,28 72,44 63,72 37,72 28,44"
        stroke="#FFD007"
        strokeWidth="1"
        strokeDasharray="3 3"
        opacity="0.6"
      />
    </svg>
  );
}

// The upload sheet is shared by both the empty state's "Upload resume or
// portfolio" CTA and the populated state's "Update resume or portfolio"
// link — same fields, same single "Build my profile" action either way.
function ProfileUploadSheet({
  portfolioMode,
  setPortfolioMode,
  portfolioLink,
  setPortfolioLink,
  portfolioFile,
  setPortfolioFile,
  resumeMode,
  setResumeMode,
  resumeLink,
  setResumeLink,
  resumeFile,
  setResumeFile,
  canBuild,
  building,
  buildStep,
  errorMsg,
  onClose,
  onSubmit
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  function handleClose() {
    if (building) return;
    setVisible(false);
    setTimeout(onClose, 220);
  }

  // full screen, so it has to sit outside the sheet's transformed box
  if (building) return <ProfileBuildingScreen status={buildStep} />;

  return (
    <div className="fixed inset-0 z-[70] flex items-end md:items-center md:justify-center">
      <div
        className={`absolute inset-0 transition-opacity duration-300 ${visible ? "opacity-100" : "opacity-0"}`}
        style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
        onClick={handleClose}
      />
      <div
        className={`relative w-full md:max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl md:rounded-3xl border border-[#373737] p-6 pb-8 md:pb-6 flex flex-col gap-5 transition-transform duration-300 ${
          visible ? "translate-y-0" : "translate-y-full md:translate-y-8"
        }`}
        style={{ backgroundColor: "#1c1c1f" }}
      >
        <div className="w-10 h-1 rounded-full bg-white/15 md:hidden mx-auto" />

        {(
          <>
            <div>
              <h3 className="text-white font-bold text-lg">
                Upload resume and portfolio
              </h3>
              <p className="text-white/40 text-xs mt-1">
                We need both your portfolio and your resume to build your AI
                profile.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-white/40 text-xs">Portfolio</label>
              <SourceEditor
                mode={portfolioMode}
                setMode={setPortfolioMode}
                linkValue={portfolioLink}
                setLinkValue={setPortfolioLink}
                file={portfolioFile}
                setFile={setPortfolioFile}
                accept={PORTFOLIO_ACCEPTED_TYPES}
                placeholder="https://your-portfolio.com"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-white/40 text-xs">Resume</label>
              <SourceEditor
                mode={resumeMode}
                setMode={setResumeMode}
                linkValue={resumeLink}
                setLinkValue={setResumeLink}
                file={resumeFile}
                setFile={setResumeFile}
                accept={RESUME_ACCEPTED_TYPES}
                placeholder="https://drive.google.com/..."
              />
            </div>

            {errorMsg && <p className="text-red-400 text-xs">{errorMsg}</p>}

            <button data-cta="app_profile_build_my_profile"
              type="button"
              onClick={onSubmit}
              disabled={!canBuild}
              className="w-full bg-evolve-yellow text-evolve-black font-extrabold text-sm rounded-2xl px-6 py-3.5 disabled:opacity-40 active:opacity-80 transition-opacity"
            >
              Build my profile
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ── "My Profile" tab — starts empty (participation at zero, a "populate
   your profile" prompt); uploading a resume/portfolio runs extraction + AI
   analysis in one chained action and reveals the full AI-built profile
   (participation stats, a verification card, and AIProfileReveal's radar/
   donut/timeline) in place. Previously this lived inside MyAccountPanel
   behind the avatar menu — moved here so it's the tab's own first-class
   content instead of something buried in account settings. ── */
// aiEnabled: the admin switch (app_settings.ai_profile_building_enabled) —
//   off hides building, the AI profile and verification for the user.
// aiOnly: just the AI-profile part, for the phone layout
//   (src/components/platform/ProfileHome.jsx), which has its own header.
export function ProfileTabPane({ user, aiEnabled = true, aiOnly = false }) {
  const [loaded, setLoaded] = useState(false);

  const [portfolioLink, setPortfolioLink] = useState("");
  const [portfolioFileUrl, setPortfolioFileUrl] = useState(null);
  const [portfolioFile, setPortfolioFile] = useState(null);
  const [portfolioMode, setPortfolioMode] = useState("link");

  const [resumeLink, setResumeLink] = useState("");
  const [resumeFileUrl, setResumeFileUrl] = useState(null);
  const [resumeFile, setResumeFile] = useState(null);
  const [resumeMode, setResumeMode] = useState("link");

  const [aiProfile, setAiProfile] = useState(null);
  const [savedSocialLinks, setSavedSocialLinks] = useState([]);
  // what's actually saved (the link/file state above also tracks the
  // upload sheet's in-progress edits) — drives the header's pills
  const [savedSources, setSavedSources] = useState({ portfolio: null, resume: null });

  const [uploadOpen, setUploadOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildStep, setBuildStep] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [verificationStatus, setVerificationStatus] = useState(null);
  const [verificationSlot, setVerificationSlot] = useState(null);
  const [verificationSlotId, setVerificationSlotId] = useState(null);
  const [verificationMeetLink, setVerificationMeetLink] = useState(null);
  const [verificationNotes, setVerificationNotes] = useState(null);
  // Calendly link for invited cohorts (verification_booking_url.sql)
  const [verificationBookingUrl, setVerificationBookingUrl] = useState(null);
  const [isPublic, setIsPublic] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [verifyFlowOpen, setVerifyFlowOpen] = useState(false);
  const [verifyRescheduling, setVerifyRescheduling] = useState(false);

  const [participation, setParticipation] = useState({
    webinars: 0,
    amas: 0,
    community: 0,
    quizzes: 0,
    resources: 0
  });

  // after-trial access (src/lib/membership.js): the verified badge and the
  // public page only hold while the trial or a plan is running — on
  // pay-as-you-go the header drops back to plain and a "Profile is
  // private" card offers the plans instead.
  const membership = useMembership();
  const { access } = membership;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select(
          "portfolio_link, portfolio_file_url, resume_link, resume_file_url, ai_profile, social_links, username, ai_profile_public, verification_status, verification_slot_id, verification_meet_link, verification_notes, verification_booking_url, verification_slots!profiles_verification_slot_id_fkey(starts_at)"
        )
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        setPortfolioLink(data.portfolio_link || "");
        setPortfolioFileUrl(data.portfolio_file_url || null);
        setResumeLink(data.resume_link || "");
        setResumeFileUrl(data.resume_file_url || null);
        setSavedSources({
          portfolio: data.portfolio_link || data.portfolio_file_url || null,
          resume: data.resume_link || data.resume_file_url || null
        });
        setAiProfile(data.ai_profile || null);
        setSavedSocialLinks(data.social_links || []);
        setIsPublic(!!data.ai_profile_public);
        setVerificationStatus(data.verification_status || null);
        setVerificationSlotId(data.verification_slot_id || null);
        setVerificationSlot(data.verification_slots || null);
        setVerificationMeetLink(data.verification_meet_link || null);
        setVerificationNotes(data.verification_notes || null);
        setVerificationBookingUrl(data.verification_booking_url || null);
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  // Real counts where we actually track them (event registrations, split by
  // events.event_type); community activities/quizzes/resources have no
  // participation tracking yet, so they stay at zero until that exists —
  // better an honest zero than a fabricated number.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: registrations } = await supabase
        .from("event_registrations")
        .select("event_id")
        .eq("user_id", user.id)
        .eq("status", "registered");
      const eventIds = (registrations || []).map((r) => r.event_id);
      const { data: events } = eventIds.length
        ? await supabase
            .from("events")
            .select("id, event_type")
            .in("id", eventIds)
        : { data: [] };
      if (cancelled) return;
      const amas = (events || []).filter((e) => e.event_type === "AMA").length;
      const webinars = (events || []).length - amas;
      setParticipation((p) => ({ ...p, webinars, amas }));
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const shareUrl = user?.username
    ? `${window.location.origin}/profile/${user.username}`
    : "";

  function handleCopyShareLink() {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  }

  async function handlePublish() {
    setPublishing(true);
    setErrorMsg("");
    const { data: savedRows, error } = await supabase
      .from("profiles")
      .update({ ai_profile_public: true })
      .eq("id", user.id)
      .select("ai_profile_public");
    if (error || !savedRows || savedRows.length === 0 || !savedRows[0].ai_profile_public) {
      setErrorMsg(
        error?.message ||
          "couldn't publish your profile — make sure verification is complete."
      );
    } else {
      setIsPublic(true);
    }
    setPublishing(false);
  }

  async function handleUnpublish() {
    setPublishing(true);
    setErrorMsg("");
    const { error } = await supabase
      .from("profiles")
      .update({ ai_profile_public: false })
      .eq("id", user.id);
    if (!error) setIsPublic(false);
    setPublishing(false);
  }

  // "Re-upload & reapply" — the only status change a user can make
  // themselves besides starting verification (see profiles_protect_
  // verification trigger); clears the previous round's meet link/notes
  // on the DB side and sends them straight into the upload sheet.
  async function handleReapply() {
    setErrorMsg("");
    const { error } = await supabase
      .from("profiles")
      .update({ verification_status: null })
      .eq("id", user.id);
    if (!error) {
      setVerificationStatus(null);
      setVerificationSlot(null);
      setVerificationSlotId(null);
      setVerificationMeetLink(null);
      setVerificationNotes(null);
      setUploadOpen(true);
    }
  }

  function handleVerifyBooked({ status, slot }) {
    setVerificationStatus(status);
    setVerificationSlot(slot ? { starts_at: slot.starts_at } : null);
    setVerificationSlotId(slot?.id || null);
    setVerifyFlowOpen(false);
    setVerifyRescheduling(false);
  }

  // the "you're evolve verified" moment — an admin flips the status, so the
  // first time the owner lands here afterwards they get the badge sheet +
  // confetti with Publish & share. Once per user (localStorage).
  useEffect(() => {
    if (!loaded || verificationStatus !== "verified" || !access.full || !user?.id) return;
    if (!aiEnabled) return; // AI profile switched off from the admin panel
    const key = `evolve_verified_sheet_seen_${user.id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      return;
    }
    membership.showVerified(isPublic ? handleCopyShareLink : handlePublish);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, verificationStatus, access.full, user?.id, aiEnabled]);

  async function uploadFile(file, prefix) {
    const ext = file.name.split(".").pop();
    const path = `${user.id}/${prefix}-${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from("portfolio-files")
      .upload(path, file, { upsert: true });
    if (uploadErr) throw new Error(uploadErr.message);
    const { data } = supabase.storage
      .from("portfolio-files")
      .getPublicUrl(path);
    return data?.publicUrl || null;
  }

  // both are required to build the AI profile — a file uploaded on an
  // earlier build still counts, so updating doesn't force a re-upload
  const hasPortfolioValue =
    (portfolioMode === "link" ? !!portfolioLink.trim() : !!portfolioFile) ||
    !!portfolioFileUrl;
  const hasResumeValue =
    (resumeMode === "link" ? !!resumeLink.trim() : !!resumeFile) ||
    !!resumeFileUrl;
  const canBuild = hasPortfolioValue && hasResumeValue;

  async function handleBuildProfile() {
    setErrorMsg("");
    if (!canBuild) {
      setErrorMsg(
        !hasPortfolioValue && !hasResumeValue
          ? "add both your portfolio and your resume first."
          : !hasPortfolioValue
            ? "add your portfolio too — we need both to build your profile."
            : "add your resume too — we need both to build your profile."
      );
      return;
    }

    setBuilding(true);
    let step = 0;
    setBuildStep(PROFILE_BUILD_MESSAGES[0]);
    const cycle = setInterval(() => {
      step = (step + 1) % PROFILE_BUILD_MESSAGES.length;
      setBuildStep(PROFILE_BUILD_MESSAGES[step]);
    }, 1800);

    try {
      const payload = {};
      if (portfolioMode === "link" && portfolioLink.trim()) {
        payload.portfolio_link = portfolioLink.trim();
        payload.portfolio_file_url = null;
      } else if (portfolioMode === "file" && portfolioFile) {
        payload.portfolio_file_url = await uploadFile(
          portfolioFile,
          "portfolio"
        );
        payload.portfolio_link = null;
      }
      if (resumeMode === "link" && resumeLink.trim()) {
        payload.resume_link = resumeLink.trim();
        payload.resume_file_url = null;
      } else if (resumeMode === "file" && resumeFile) {
        payload.resume_file_url = await uploadFile(resumeFile, "resume");
        payload.resume_link = null;
      }

      if (Object.keys(payload).length > 0) {
        // .select() after the update is required to catch the classic RLS
        // trap: an UPDATE blocked by a row-level-security policy matches
        // zero rows and comes back with error === null.
        const { data: savedRows, error: saveErr } = await supabase
          .from("profiles")
          .update(payload)
          .eq("id", user.id)
          .select(
            "id, portfolio_link, portfolio_file_url, resume_link, resume_file_url"
          );
        if (saveErr) {
          throw new Error(saveErr.message || "couldn't save your changes");
        }
        if (!savedRows || savedRows.length === 0) {
          throw new Error(
            "your changes didn't save — the update matched no rows (likely a permissions issue)."
          );
        }
        const saved = savedRows[0];
        setPortfolioLink(saved.portfolio_link || "");
        setPortfolioFileUrl(saved.portfolio_file_url || null);
        setResumeLink(saved.resume_link || "");
        setResumeFileUrl(saved.resume_file_url || null);
        setSavedSources({
          portfolio: saved.portfolio_link || saved.portfolio_file_url || null,
          resume: saved.resume_link || saved.resume_file_url || null
        });
      }

      const extractRes = await fetch(
        `${SUPABASE_URL}/functions/v1/extract-profile-data`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            apikey: SUPABASE_ANON_KEY
          },
          body: JSON.stringify({ user_id: user.id })
        }
      );
      const extractJson = await extractRes.json();
      if (!extractRes.ok)
        throw new Error(extractJson?.error || "extraction failed");

      // pull plain, evidenced facts (work, education, projects, clients…)
      // from everything scraped — the AI profile is then built on these.
      // Runs with the person's own session; if it fails, the profile is
      // still built straight from the scrape, so it never blocks.
      try {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess?.session?.access_token;
        if (token) {
          const factsRes = await fetch(
            `${SUPABASE_URL}/functions/v1/extract-profile-facts`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
                apikey: SUPABASE_ANON_KEY
              },
              body: JSON.stringify({ user_id: user.id })
            }
          );
          if (!factsRes.ok)
            console.warn("profile facts:", (await factsRes.text()).slice(0, 300));
        }
      } catch (factsErr) {
        console.warn("profile facts:", factsErr?.message);
      }

      const analyzeRes = await fetch(
        `${SUPABASE_URL}/functions/v1/analyze-profile-data`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            apikey: SUPABASE_ANON_KEY
          },
          body: JSON.stringify({ user_id: user.id })
        }
      );
      const analyzeJson = await analyzeRes.json();
      if (!analyzeRes.ok)
        throw new Error(analyzeJson?.error || "AI analysis failed");

      setAiProfile(analyzeJson.ai_profile);
      setUploadOpen(false);
      // mark this as built by the user (not pre-generated by the team) —
      // the first self-build only, so rebuilds don't move the date.
      // Admin dashboard → "user ai profiles", platform report, user
      // analytics. Never blocks the flow.
      supabase
        .from("profiles")
        .update({ ai_profile_self_built_at: new Date().toISOString() })
        .eq("id", user.id)
        .is("ai_profile_self_built_at", null)
        .then(({ error }) => error && console.warn("ai_profile_self_built_at:", error.message));
      // reference: once the profile is built, nudge them to get verified
      if (!verificationStatus) {
        setTimeout(
          () =>
            membership.showVerifyPrompt(() => {
              setVerifyRescheduling(false);
              setVerifyFlowOpen(true);
            }),
          700
        );
      }
    } catch (err) {
      setErrorMsg(err.message || "something went wrong");
    } finally {
      clearInterval(cycle);
      setBuilding(false);
    }
  }

  if (!loaded) return null;

  const participationCounts = PARTICIPATION_CATEGORIES.map((c) =>
    c.keys.reduce((sum, k) => sum + (participation[k] || 0), 0)
  );

  // One credentials line under the username — academic details for those
  // who onboarded as a student, field/designation for professionals, never
  // both. Older profiles without a `role` fall back to whichever set of
  // fields they actually have.
  const isProfessional =
    user?.role === "professional" ||
    (!user?.role && !!user?.designation && !user?.school_name);
  const credentialsLine = isProfessional
    ? [
        user?.designation && user.designation !== "NA"
          ? user.designation
          : null,
        user?.work_status
      ]
        .filter(Boolean)
        .join(" · ")
    : [
        [user?.program, user?.standard].filter(Boolean).join(", "),
        user?.school_name
      ]
        .filter(Boolean)
        .join(" · ");

  // Verify replaces the old Update button (updating the profile moved to
  // the refresh icon on the competency matrix). Only offered before a
  // verification round has started — once one's in flight, VerifyCard
  // below shows its status instead.
  const aiOn = ENABLE_PORTFOLIO_AI && aiEnabled;
  const canVerify = aiOn && aiProfile;
  const wasVerified = canVerify && verificationStatus === "verified";
  const isVerified = wasVerified && access.full;
  const profileLocked = wasVerified && !access.full;
  const verifyButton = canVerify && !verificationStatus && (
    <button data-cta="app_profile_verify"
      type="button"
      onClick={() => {
        setVerifyRescheduling(false);
        setVerifyFlowOpen(true);
      }}
      className="self-start flex items-center gap-1.5 bg-evolve-yellow text-evolve-black font-bold text-xs rounded-full px-5 py-2 active:opacity-80 transition-opacity"
    >
      Verify
    </button>
  );

  return (
    <div className="flex flex-col gap-6">
      {/* identity header — shared by mobile and desktop. The old page
          sidebar no longer shows identity for the owner on the profile tab
          (see PublicProfile.jsx), so this is the only place avatar/name/
          credentials render here. Once verified it becomes the gold
          "evolve verified" card with a looping metal-gloss sweep. */}
      {aiOnly && verifyButton}
      {!aiOnly && (
      <div
        className={
          isVerified
            ? "verified-gloss relative overflow-hidden rounded-3xl border border-[#b8860b]/60 p-5 sm:p-7 flex items-center gap-4 sm:gap-6 min-w-0 shadow-[0_10px_40px_-12px_rgba(255,208,7,0.45)]"
            : "flex items-center gap-4 min-w-0"
        }
        style={
          isVerified
            ? {
                background:
                  "linear-gradient(110deg, #FFE98A 0%, #FFD007 45%, #E8A800 100%)"
              }
            : undefined
        }
      >
        <div
          className={`relative flex-shrink-0 ${
            isVerified ? "w-20 h-20 sm:w-28 sm:h-28" : "w-16 h-16"
          }`}
        >
          <div
            className={`w-full h-full rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-white font-bold ${
              isVerified
                ? "text-2xl sm:text-3xl border-[3px] border-[#8a6d1f] bg-gradient-to-br from-[#a855f7] to-[#db2777]"
                : "text-xl"
            }`}
          >
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              (user?.name || "?")[0].toUpperCase()
            )}
          </div>
          <TrialClockBadge
            size={isVerified ? 26 : 22}
            ending={access.phase === "ended" && access.mode === "payg"}
            onClick={membership.openTrialStatus}
            className="absolute -bottom-0.5 -right-0.5"
          />
        </div>
        <div className="relative min-w-0 flex flex-col gap-1">
          {isVerified && (
            <span className="flex items-center gap-1.5 text-[#1a1a1a] text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.12em]">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2.5l2.4 1.8 3 .1.9 2.9 2.4 1.8-.9 2.9.9 2.9-2.4 1.8-.9 2.9-3 .1L12 21.5l-2.4-1.8-3-.1-.9-2.9-2.4-1.8.9-2.9-.9-2.9 2.4-1.8.9-2.9 3-.1z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M8.5 12.2l2.3 2.3 4.7-4.8"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              evolve verified
            </span>
          )}
          <h1
            className={`font-bold truncate ${
              isVerified
                ? "text-[#1a1a1a] text-2xl sm:text-4xl"
                : "text-white text-xl"
            }`}
          >
            {user?.name || "evolve designer"}
          </h1>
          <p
            className={`text-xs sm:text-sm ${
              isVerified ? "text-[#1a1a1a]/70" : "text-white/40"
            }`}
          >
            @{user?.username}
            {credentialsLine && ` · ${credentialsLine}`}
          </p>
          {verifyButton && <div className="mt-1">{verifyButton}</div>}
        </div>
        <ProfileSourceLinks
          portfolio={savedSources.portfolio}
          resume={savedSources.resume}
          dark={isVerified}
        />
      </div>
      )}

      {profileLocked && (
        <div className="at-priv">
          <span className="ic">{MEMBERSHIP_ICONS.lock}</span>
          <span className="tx">Profile is private</span>
          <button data-cta="app_profile_unlock_with_plan" type="button" onClick={() => membership.openPlans(2)}>
            Unlock with a plan
          </button>
        </div>
      )}

      {/* verified: Publish sits right under the gold card; once published,
          the share link + unpublish take its place. */}
      {isVerified &&
        (isPublic ? (
          <div className="flex flex-wrap items-center gap-2 -mt-2">
            <input
              readOnly
              value={shareUrl}
              className="flex-1 min-w-0 text-xs text-white/70 bg-white/5 border border-[#373737] rounded-xl px-3 py-2.5 outline-none"
            />
            <button data-cta="app_profile_copy_share_link"
              type="button"
              onClick={handleCopyShareLink}
              className="bg-evolve-yellow text-evolve-black font-bold text-sm rounded-xl px-5 py-2.5 active:opacity-80 transition-opacity flex-shrink-0"
            >
              {linkCopied ? "Copied ✓" : "Copy link"}
            </button>
            <button data-cta="app_profile_unpublish"
              type="button"
              onClick={handleUnpublish}
              disabled={publishing}
              className="text-white/40 text-xs font-semibold px-2 hover:text-white/70 disabled:opacity-40"
            >
              Unpublish
            </button>
          </div>
        ) : (
          <button data-cta="app_profile_publish"
            type="button"
            onClick={handlePublish}
            disabled={publishing}
            className="self-start -mt-2 bg-evolve-yellow text-evolve-black font-bold text-sm rounded-xl px-6 py-2.5 disabled:opacity-40 active:opacity-80 transition-opacity"
          >
            {publishing ? "Publishing…" : "Publish"}
          </button>
        ))}

      {/* the idle "Get evolve verified" card is gone (the Verify button
          above starts the flow) and the verified state lives in the header
          card above; in-flight states (booked/verifying/needs attention)
          still render here. */}
      {aiOn &&
        aiProfile &&
        verificationStatus &&
        !wasVerified && (
        <VerifyCard
          status={verificationStatus}
          slot={verificationSlot}
          meetLink={verificationMeetLink}
          notes={verificationNotes}
          isPublic={isPublic}
          publishing={publishing}
          onStart={() => {
            setVerifyRescheduling(false);
            setVerifyFlowOpen(true);
          }}
          onReschedule={() => {
            setVerifyRescheduling(true);
            setVerifyFlowOpen(true);
          }}
          onReapply={handleReapply}
          onPublish={handlePublish}
          onUnpublish={handleUnpublish}
          shareUrl={shareUrl}
          copied={linkCopied}
          onCopyLink={handleCopyShareLink}
        />
      )}

      {/* hidden until the AI profile exists — a brand-new account only
          sees the "Build your evolve profile" prompt below */}
      {!aiOnly && (!aiOn || aiProfile) && (
        <div className="rounded-[18px] border border-white/[0.08] bg-[#1c1c1e] px-4 pt-1.5 pb-4">
          <p className="text-white font-bricolage font-extrabold text-base pt-2.5 mb-3">
            evolve participation
          </p>
          <div className="grid grid-cols-3 gap-2">
            {PARTICIPATION_CATEGORIES.map((c, i) => (
              <ParticipationTile
                key={c.label}
                label={c.label}
                value={participationCounts[i]}
              />
            ))}
          </div>
        </div>
      )}

      {aiOn &&
        (aiProfile ? (
          <>
            <AIProfileReveal
              profile={aiProfile}
              portfolioLink={portfolioLink}
              portfolioFileUrl={portfolioFileUrl}
              resumeLink={resumeLink}
              resumeFileUrl={resumeFileUrl}
              socialLinks={savedSocialLinks}
              onUpdate={() => setUploadOpen(true)}
            />

            <p className="text-white/40 text-xs leading-relaxed -mt-2">
              AI can make mistakes - please reach out to{" "}
              <a
                href="mailto:content@evolvedesign.academy"
                className="text-white/60 underline hover:text-evolve-yellow"
              >
                content@evolvedesign.academy
              </a>{" "}
              to report inaccuracies
            </p>

            {errorMsg && !uploadOpen && (
              <p className="text-red-400 text-xs">{errorMsg}</p>
            )}
          </>
        ) : (
          // reference .jc-populate (is-basic): ghost pentagon with a dashed
          // yellow shape, "Build your evolve profile", Get started
          <div
            className="flex flex-col items-center justify-center text-center rounded-3xl px-6 py-8 min-h-[60vh] md:min-h-0"
            style={{ background: "#232325", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <svg viewBox="0 0 400 400" aria-hidden="true" className="w-[200px] h-auto">
              {BUILD_RINGS.map((r) => (
                <path key={r} d={`M ${pentagon(r)} Z`} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
              ))}
              {Array.from({ length: 5 }, (_, i) => {
                const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
                return <line key={i} x1="200" y1="200" x2={200 + 145 * Math.cos(a)} y2={200 + 145 * Math.sin(a)} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />;
              })}
              <path
                d="M 200.0,113.0 L 332.4,157.0 L 273.3,300.9 L 169.3,242.2 L 161.4,187.5 Z"
                fill="rgba(255,208,7,0.07)"
                stroke="rgba(255,208,7,0.55)"
                strokeWidth="2.5"
                strokeDasharray="6 8"
                strokeLinejoin="round"
              />
            </svg>
            <p className="font-bricolage font-extrabold text-2xl text-white mt-[22px] mb-2.5">
              Build your evolve profile
            </p>
            <p className="text-[15px] leading-normal max-w-[290px] mb-7" style={{ color: "#9a9a9a" }}>
              Share your resume and portfolio. We'll map your skills, strengths and journey for you.
            </p>
            <button data-cta="app_profile_get_started_upload"
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-2 bg-evolve-yellow text-[#161616] font-bold text-[15px] rounded-[14px] px-7 py-3.5 active:scale-[0.97] transition-transform"
            >
              Get started
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
            {errorMsg && !uploadOpen && (
              <p className="text-red-400 text-xs mt-3">{errorMsg}</p>
            )}
          </div>
        ))}

      {aiOn && uploadOpen && (
        <ProfileUploadSheet
          portfolioMode={portfolioMode}
          setPortfolioMode={setPortfolioMode}
          portfolioLink={portfolioLink}
          setPortfolioLink={setPortfolioLink}
          portfolioFile={portfolioFile}
          setPortfolioFile={setPortfolioFile}
          resumeMode={resumeMode}
          setResumeMode={setResumeMode}
          resumeLink={resumeLink}
          setResumeLink={setResumeLink}
          resumeFile={resumeFile}
          setResumeFile={setResumeFile}
          canBuild={canBuild}
          building={building}
          buildStep={buildStep}
          errorMsg={errorMsg}
          onClose={() => setUploadOpen(false)}
          onSubmit={handleBuildProfile}
        />
      )}

      <VerifyFlowModal
        open={verifyFlowOpen}
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          verification_slot_id: verificationSlotId,
          verification_booking_url: verificationBookingUrl
        }}
        startAtSlot={verifyRescheduling}
        onClose={() => {
          setVerifyFlowOpen(false);
          setVerifyRescheduling(false);
        }}
        onBooked={handleVerifyBooked}
      />
    </div>
  );
}

/* ── "My Account" — edit name/username, view (read-only) onboarding
   answers, disabled email ───────────────────────────────────────────────── */
export function MyAccountPanel({ onBack, onSaved }) {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [usernameError, setUsernameError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  // fixed at mount — the questions already answered at onboarding, each
  // editable here in place. Doesn't re-derive as persona/etc. are edited so
  // the set of visible rows doesn't shift under the person mid-edit.
  const [answeredQuestions] = useState(() =>
    QUESTIONS.filter((q) => {
      if (q.id === "name") return false;
      if (q.condition && !q.condition(user || {})) return false;
      const val = user?.[q.id];
      return Array.isArray(val) ? val.length > 0 : !!val;
    })
  );

  const [onboardingDraft, setOnboardingDraft] = useState(() => {
    const draft = {};
    answeredQuestions.forEach((q) => {
      if (CHIP_MULTI_STRING.has(q.id)) {
        draft[q.id] = (user?.[q.id] || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      } else {
        draft[q.id] = user?.[q.id];
      }
    });
    return draft;
  });

  // auto-suggest a username from the name — only once the person actually
  // edits the name field (not on initial mount, which would clobber their
  // existing username with a freshly-slugified one), and only until they
  // edit the username field themselves, so it never overrides a deliberate
  // choice either.
  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (!usernameTouched) setUsername(slugify(name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  function onboardingFieldChanged(q) {
    const draftVal = onboardingDraft[q.id];
    if (CHIP_MULTI_STRING.has(q.id)) {
      const original = (user?.[q.id] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return draftVal.join(",") !== original.join(",");
    }
    if (Array.isArray(draftVal)) {
      const original = user?.[q.id] || [];
      return draftVal.join(",") !== original.join(",");
    }
    return draftVal !== (user?.[q.id] ?? draftVal);
  }

  const onboardingDirty = answeredQuestions.some(onboardingFieldChanged);
  const dirty =
    name !== (user?.name || "") ||
    username !== (user?.username || "") ||
    onboardingDirty;

  async function handleSave() {
    if (!name.trim()) {
      setUsernameError("");
      return;
    }
    setSaving(true);
    setUsernameError("");
    setSaveError("");

    if (username !== (user?.username || "")) {
      if (!username.trim()) {
        setUsernameError("Username can't be empty.");
        setSaving(false);
        return;
      }
      const { data: taken } = await supabase
        .from("profiles")
        .select("id")
        .eq("username", username)
        .neq("id", user.id)
        .maybeSingle();
      if (taken) {
        setUsernameError("That username's already taken — try another.");
        setSaving(false);
        return;
      }
    }

    const usernameChanged = username !== (user?.username || "");
    const payload = { name: name.trim(), username };
    answeredQuestions.forEach((q) => {
      if (!onboardingFieldChanged(q)) return;
      payload[q.id] = CHIP_MULTI_STRING.has(q.id)
        ? onboardingDraft[q.id].join(", ")
        : onboardingDraft[q.id];
    });

    // .select() is required to catch an update blocked by a row-level-
    // security policy — that fails silently (error === null, 0 rows
    // affected) unless the affected rows are actually asked for back.
    const { data: savedRows, error: saveErr } = await supabase
      .from("profiles")
      .update(payload)
      .eq("id", user.id)
      .select("id");
    if (saveErr || !savedRows || savedRows.length === 0) {
      setSaveError(
        saveErr?.message ||
          "your changes didn't save — the update matched no rows (likely a permissions issue)."
      );
      setSaving(false);
      return;
    }
    await refreshUser();
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    // the page this panel lives on is keyed off the username in the URL —
    // if it just changed, the caller needs to move to the new URL or the
    // page will 404 against the now-stale one.
    if (usernameChanged) onSaved?.(username);
  }

  return (
    <div className="flex flex-col gap-6 max-w-xl">
      <BackHeader title="My Account" onBack={onBack} />

      <div className="flex flex-col gap-5">
        <div className="w-20 h-20 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-white text-2xl font-bold">
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            (user?.name || "?")[0].toUpperCase()
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-white/40 text-xs">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full text-sm text-white outline-none border border-[#373737] rounded-xl px-4 py-3 transition-colors focus:border-evolve-yellow/60"
            style={{ backgroundColor: "rgba(255,255,255,0.03)" }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-white/40 text-xs">Username</label>
          <input
            type="text"
            value={username}
            onChange={(e) => {
              setUsernameTouched(true);
              setUsername(slugify(e.target.value));
              setUsernameError("");
            }}
            className="w-full text-sm text-white outline-none border border-[#373737] rounded-xl px-4 py-3 transition-colors focus:border-evolve-yellow/60"
            style={{ backgroundColor: "rgba(255,255,255,0.03)" }}
          />
          {usernameError && (
            <p className="text-red-400 text-xs">{usernameError}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-white/40 text-xs">Email</label>
          <input
            type="email"
            value={user?.email || ""}
            disabled
            className="w-full text-sm text-white/40 outline-none border border-[#373737] rounded-xl px-4 py-3 cursor-not-allowed"
            style={{ backgroundColor: "rgba(255,255,255,0.03)" }}
          />
        </div>

        {answeredQuestions.length > 0 && (
          <div className="border border-evolve-yellow/20 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOnboardingOpen((v) => !v)}
              className="w-full flex items-center gap-2 px-4 py-3.5 text-left"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-evolve-yellow flex-shrink-0" />
              <span className="text-white text-sm font-bold flex-1">
                Onboarding Questions
              </span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="none"
                className={`text-evolve-yellow/70 transition-transform ${onboardingOpen ? "rotate-180" : ""}`}
              >
                <path
                  d="M5 7.5L10 12.5L15 7.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            {onboardingOpen && (
              <div className="flex flex-col px-4 pb-4">
                {answeredQuestions.map((q, i) => {
                  const draftVal = onboardingDraft[q.id];
                  const options =
                    typeof q.chips === "function"
                      ? q.chips(user || {})
                      : q.chips;
                  const isChipSingle = CHIP_SINGLE.has(q.id) && options?.length;
                  const isChipMulti =
                    (CHIP_MULTI_ARRAY.has(q.id) ||
                      CHIP_MULTI_STRING.has(q.id)) &&
                    options?.length;
                  const label = q.cardLabel
                    ? q.cardLabel[0].toUpperCase() + q.cardLabel.slice(1)
                    : q.id;
                  return (
                    <div
                      key={q.id}
                      className={`flex flex-col gap-2 py-4 ${i > 0 ? "border-t border-evolve-yellow/10" : ""}`}
                    >
                      <label className="text-white/40 text-xs">{label}</label>
                      {isChipSingle || isChipMulti ? (
                        <ChipField
                          options={options}
                          value={draftVal}
                          multi={isChipMulti}
                          onChange={(next) =>
                            setOnboardingDraft((d) => ({ ...d, [q.id]: next }))
                          }
                        />
                      ) : (
                        <input
                          type="text"
                          value={draftVal || ""}
                          onChange={(e) =>
                            setOnboardingDraft((d) => ({
                              ...d,
                              [q.id]: e.target.value
                            }))
                          }
                          className="w-full text-sm text-white outline-none border border-[#373737] rounded-xl px-4 py-3 transition-colors focus:border-evolve-yellow/60"
                          style={{ backgroundColor: "rgba(255,255,255,0.03)" }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {saveError && <p className="text-red-400 text-xs">{saveError}</p>}

        <button data-cta="app_account_save_changes"
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="self-start bg-evolve-yellow text-evolve-black font-bold text-sm rounded-2xl px-7 py-3.5 disabled:opacity-40 active:opacity-80 transition-opacity"
        >
          {saving ? "Saving…" : saved ? "Saved ✓" : "Save changes"}
        </button>
      </div>
    </div>
  );
}

/* ── "Invoice" — payment/transaction history across mentorship + portfolio
   review, the only two paid programmes on the platform right now ──────────── */
export function InvoicePanel({ onBack }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: mentorship }, { data: portfolio }] = await Promise.all([
        supabase
          .from("mentorship_payments")
          .select("id, plan, amount, currency, status, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("portfolio_review_payments")
          .select("id, amount, currency, status, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
      ]);

      const merged = [
        ...(mentorship || []).map((r) => ({
          id: `m_${r.id}`,
          label: `Mentorship — ${r.plan}`,
          amount: r.amount / 100,
          currency: r.currency,
          status: r.status,
          date: r.created_at
        })),
        ...(portfolio || []).map((r) => ({
          id: `p_${r.id}`,
          label: "Portfolio Review",
          amount: r.amount,
          currency: r.currency,
          status: r.status,
          date: r.created_at
        }))
      ].sort((a, b) => new Date(b.date) - new Date(a.date));

      if (!cancelled) {
        setRows(merged);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const STATUS_STYLE = {
    success: "text-evolve-inchworm",
    pending: "text-evolve-yellow",
    failed: "text-red-400",
    refunded: "text-white/40"
  };

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <BackHeader title="Invoice" onBack={onBack} />
      <p className="text-white/40 text-sm -mt-3">
        Your payment history across every evolve programme.
      </p>

      {loading ? (
        <p className="text-white/40 text-sm">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-white/40 text-sm">No payments yet.</p>
      ) : (
        <div className="flex flex-col">
          {rows.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-3 py-4 border-b border-[#373737]"
            >
              <div className="min-w-0">
                <p className="text-white text-sm font-semibold">{r.label}</p>
                <p className="text-white/40 text-xs mt-0.5">
                  {fmtDate(r.date)}
                </p>
              </div>
              <div className="flex items-center gap-4 flex-shrink-0">
                <span
                  className={`text-xs font-bold uppercase tracking-wide ${STATUS_STYLE[r.status] || "text-white/40"}`}
                >
                  {r.status}
                </span>
                <span className="text-white font-bold text-sm">
                  {fmtRupees(r.amount)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
