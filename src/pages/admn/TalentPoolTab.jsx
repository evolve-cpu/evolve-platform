import { useEffect, useState } from "react";
import { supabaseAdmin, callAdminApi } from "../../supabaseAdminClient";
import CandidatesSection from "./CandidatesSection";
import { AI_PROFILE_SETTING, setAppSettingLocally } from "../../lib/appSettings";

/* Admin → "talent pool & platform" (platform_redesign_talent_pool.sql):
     1. platform switches — AI profile building on / off for users
     2. add candidates — profiles for people who emailed us (CandidatesSection.jsx)
     3. talent pool applications — approve (adds Network), reject with a reason
   Admin → "earn with evolve" (EarnSubmissionsTab, same file: shared pieces):
     Earn with evolve submissions — approve / reject / ask for changes, then the links
     and reach people add once a post is live, and the bank details to pay
     (earn_bank_updates.sql)
   Writes go through supabaseAdmin (service role), which is what the
   profiles trigger requires for decisions. */

const Y = "#FFD007";
const card = { backgroundColor: "#111", border: "1px solid #262626" };
const inputStyle = { backgroundColor: "#0d0d0d", border: "1px solid #262626" };
const label = { color: "#666" };
const STATUS_COLOR = { review: Y, approved: "#22c55e", rejected: "#ef4444" };
const POOL_LABEL = { review: "under review", approved: "approved", rejected: "not approved" };
// earn posts: "rejected" means needs changes, a flat no is "declined"
const EARN_LABEL = { review: "under review", approved: "approved", rejected: "needs changes", declined: "rejected" };
const EARN_COLOR = { ...STATUS_COLOR, rejected: "#f97316", declined: "#ef4444" };

function fmt(dt) {
  if (!dt) return "—";
  return new Date(dt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
const href = (v) => (/^https?:/i.test(v || "") ? v : `https://${v}`);

function Pill({ status, labels, colors = STATUS_COLOR }) {
  return (
    <span className="text-[10px] font-bold uppercase rounded-full px-2 py-0.5" style={{ background: `${colors[status]}22`, color: colors[status] }}>
      {labels[status] || status}
    </span>
  );
}

function Filter({ value, onChange, labels, counts }) {
  return (
    <div className="flex flex-wrap gap-1.5 mb-3">
      {[...Object.keys(labels), "all"].map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className="text-[11px] font-bold rounded-full px-3 py-1"
          style={value === s ? { background: Y, color: "#000" } : { border: "1px solid #333", color: "#aaa" }}
        >
          {s === "all" ? "all" : labels[s]} {counts[s] != null ? `(${counts[s]})` : ""}
        </button>
      ))}
    </div>
  );
}

export default function TalentPoolTab() {
  return (
    <div className="flex flex-col gap-8">
      <PlatformSwitches />
      <CandidatesSection />
      <PoolApplications />
    </div>
  );
}

function PlatformSwitches() {
  const [aiOn, setAiOn] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .eq("key", AI_PROFILE_SETTING)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setMsg(`couldn't read settings: ${error.message} (has platform_redesign_talent_pool.sql run?)`);
        setAiOn(data?.value === true);
      });
  }, []);

  async function toggle() {
    const next = !aiOn;
    setSaving(true);
    setMsg("");
    const { error } = await supabaseAdmin
      .from("app_settings")
      .upsert({ key: AI_PROFILE_SETTING, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    setSaving(false);
    if (error) return setMsg(`couldn't save: ${error.message}`);
    setAiOn(next);
    setAppSettingLocally(AI_PROFILE_SETTING, next);
    setMsg(next ? "AI profile building is ON for users." : "AI profile building is OFF for users.");
  }

  return (
    <section className="rounded-2xl p-5" style={card}>
      <h2 className="text-white font-bold text-base mb-1">Platform switches</h2>
      <p className="text-xs mb-4" style={label}>
        Applies to every user straight away (on their next page load).
      </p>
      <div className="flex items-center justify-between gap-4 rounded-xl p-4" style={inputStyle}>
        <div>
          <p className="text-white text-sm font-semibold">AI profile building</p>
          <p className="text-xs mt-1" style={label}>
            Off: users can't build or see their AI profile (and no verification prompts). Turn on once the AI is tuned.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!!aiOn}
          disabled={aiOn === null || saving}
          onClick={toggle}
          className="relative flex-shrink-0 w-12 h-7 rounded-full transition-colors disabled:opacity-40"
          style={{ background: aiOn ? Y : "#333" }}
        >
          <span className="absolute top-1 w-5 h-5 rounded-full bg-white transition-all" style={{ left: aiOn ? 24 : 4 }} />
        </button>
      </div>
      {msg && <p className="text-xs mt-3 text-white/60">{msg}</p>}
    </section>
  );
}

function PoolApplications() {
  const [rows, setRows] = useState(null);
  const [slots, setSlots] = useState({});
  const [filter, setFilter] = useState("review");
  const [rejecting, setRejecting] = useState(null); // profile id
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id, name, email, username, career_stage, designation, company, school_name, stream, portfolio_link, portfolio_file_url, resume_link, resume_file_url, talent_pool_status, talent_pool_reason, talent_pool_applied_at, talent_pool_decided_at, talent_pool_slot_id")
      .not("talent_pool_status", "is", null)
      .order("talent_pool_applied_at", { ascending: false });
    if (error) {
      setMsg(error.message);
      setRows([]);
      return;
    }
    setRows(data || []);
    const ids = (data || []).map((r) => r.talent_pool_slot_id).filter(Boolean);
    if (ids.length) {
      const { data: s } = await supabaseAdmin.from("verification_slots").select("id, starts_at").in("id", ids);
      setSlots(Object.fromEntries((s || []).map((x) => [x.id, x.starts_at])));
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function decide(id, status, why = null) {
    setBusy(id);
    setMsg("");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ talent_pool_status: status, talent_pool_reason: status === "rejected" ? why : null, talent_pool_decided_at: status === "review" ? null : new Date().toISOString() })
      .eq("id", id);
    setBusy(null);
    if (error) return setMsg(error.message);
    setRejecting(null);
    setReason("");
    load();
  }

  const counts = { review: 0, approved: 0, rejected: 0 };
  (rows || []).forEach((r) => (counts[r.talent_pool_status] = (counts[r.talent_pool_status] || 0) + 1));
  counts.all = rows?.length || 0;
  const list = (rows || []).filter((r) => filter === "all" || r.talent_pool_status === filter);

  return (
    <section className="rounded-2xl p-5" style={card}>
      <h2 className="text-white font-bold text-base mb-1">Talent pool applications</h2>
      <p className="text-xs mb-4" style={label}>
        Approving lists them in the pool and gives them the Network tab. Rejecting shows them your reason and lets them book a call (call times come from the verification tab’s slots).
      </p>
      <Filter value={filter} onChange={setFilter} labels={POOL_LABEL} counts={counts} />
      {msg && <p className="text-xs text-red-400 mb-3">{msg}</p>}
      {rows === null ? (
        <p className="text-xs" style={label}>loading…</p>
      ) : list.length === 0 ? (
        <p className="text-xs" style={label}>nothing here.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((r) => {
            const portfolio = r.portfolio_link || r.portfolio_file_url;
            const resume = r.resume_link || r.resume_file_url;
            const who = r.career_stage === "working" ? [r.designation, r.company].filter(Boolean).join(" at ") || "working" : [r.stream, r.school_name].filter(Boolean).join(", ") || r.career_stage || "—";
            return (
              <div key={r.id} className="rounded-xl p-4" style={inputStyle}>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-white text-sm font-bold">{r.name || "—"}</span>
                  <Pill status={r.talent_pool_status} labels={POOL_LABEL} />
                </div>
                <p className="text-xs text-white/50">
                  {r.email} · {who}
                </p>
                <p className="text-xs mt-1" style={label}>
                  applied {fmt(r.talent_pool_applied_at)}
                  {r.talent_pool_decided_at && ` · decided ${fmt(r.talent_pool_decided_at)}`}
                  {r.talent_pool_slot_id && ` · call booked ${fmt(slots[r.talent_pool_slot_id])}`}
                </p>
                <div className="flex flex-wrap gap-3 mt-2">
                  {portfolio && (
                    <a href={href(portfolio)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold underline" style={{ color: Y }}>
                      portfolio ↗
                    </a>
                  )}
                  {resume && (
                    <a href={href(resume)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold underline" style={{ color: Y }}>
                      resume ↗
                    </a>
                  )}
                </div>
                {r.talent_pool_status === "rejected" && r.talent_pool_reason && (
                  <p className="text-xs text-white/60 mt-2 whitespace-pre-line">
                    <b className="text-white/80">reason:</b> {r.talent_pool_reason}
                  </p>
                )}

                {rejecting === r.id ? (
                  <div className="mt-3">
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      rows={3}
                      placeholder="Why — the user sees this. Be specific about what to work on."
                      className="w-full text-sm text-white rounded-lg px-3 py-2 outline-none"
                      style={inputStyle}
                    />
                    <div className="flex gap-2 mt-2">
                      <button
                        type="button"
                        disabled={!reason.trim() || busy === r.id}
                        onClick={() => decide(r.id, "rejected", reason.trim())}
                        className="text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-40"
                        style={{ background: "#ef4444", color: "#fff" }}
                      >
                        reject with this reason
                      </button>
                      <button type="button" onClick={() => setRejecting(null)} className="text-xs rounded-lg px-3 py-2" style={{ color: "#aaa" }}>
                        cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {r.talent_pool_status !== "approved" && (
                      <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, "approved")} className="text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-40" style={{ background: "#22c55e", color: "#000" }}>
                        approve
                      </button>
                    )}
                    {r.talent_pool_status !== "rejected" && (
                      <button
                        type="button"
                        onClick={() => {
                          setRejecting(r.id);
                          setReason(r.talent_pool_reason || "");
                        }}
                        className="text-xs font-bold rounded-lg px-3 py-2"
                        style={{ background: "#ef444422", color: "#ef4444" }}
                      >
                        reject…
                      </button>
                    )}
                    {r.talent_pool_status !== "review" && (
                      <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, "review")} className="text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-40" style={{ border: "1px solid #333", color: "#aaa" }}>
                        move back to review
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Where to pay someone. Hidden until asked for, so it isn't on screen by default. */
function BankBox({ b }) {
  const [show, setShow] = useState(false);
  if (!b) return <p className="text-xs mt-2" style={label}>bank details: not added yet</p>;
  const rows = [
    ["name", b.account_name],
    ["bank", b.bank_name],
    ["account", b.account_number],
    ["type", b.account_type],
    ["ifsc", b.ifsc],
    ["pan", b.pan],
    ["updated", fmt(b.updated_at)]
  ];
  return (
    <div className="mt-2">
      <p className="text-xs text-white/80">
        bank details: {b.bank_name} ••••{b.account_number.slice(-4)}{" "}
        <button type="button" onClick={() => setShow((s) => !s)} aria-expanded={show} className="font-semibold underline ml-1" style={{ color: Y }}>
          {show ? "hide" : "show"}
        </button>
      </p>
      {show && (
        <dl className="grid gap-x-4 gap-y-1 mt-2 text-xs rounded-lg p-3" style={{ ...card, gridTemplateColumns: "max-content 1fr" }}>
          {rows.map(([k, v]) => [
            <dt key={k} style={label}>{k}</dt>,
            <dd key={`${k}-v`} className="text-white select-all">{v}</dd>
          ])}
        </dl>
      )}
    </div>
  );
}

/** What they added after the post went live: links and reach screenshots. */
function PostUpdates({ list }) {
  if (!list?.length) return null;
  return (
    <div className="mt-3 flex flex-col gap-3 pl-3" style={{ borderLeft: "2px solid #22c55e" }}>
      {list.map((u) => (
        <div key={u.id}>
          <p className="text-xs text-white/50">update · {fmt(u.created_at)}</p>
          {u.links.map((l) => (
            <a key={l} href={href(l)} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold underline break-all mt-1" style={{ color: Y }}>
              {l}
            </a>
          ))}
          {u.image_urls.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {u.image_urls.map((x) => (
                <a key={x} href={href(x)} target="_blank" rel="noopener noreferrer">
                  <img src={x} alt="reach screenshot" className="w-16 h-20 object-cover rounded-md" />
                </a>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function EarnSubmissionsTab() {
  const [rows, setRows] = useState(null);
  const [banks, setBanks] = useState({});
  const [updates, setUpdates] = useState({});
  const [people, setPeople] = useState({});
  const [filter, setFilter] = useState("review");
  const [noteFor, setNoteFor] = useState(null); // { id, status: "rejected" | "declined" }
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data, error } = await supabaseAdmin.from("earn_submissions").select("*").order("created_at", { ascending: false }).limit(300);
    if (error) {
      setMsg(error.message);
      setRows([]);
      return;
    }
    setRows(data || []);
    const ids = [...new Set((data || []).map((r) => r.user_id))];
    if (ids.length) {
      const [p, b, u] = await Promise.all([
        supabaseAdmin.from("profiles").select("id, name, email").in("id", ids),
        supabaseAdmin.from("bank_details").select("*").in("user_id", ids),
        supabaseAdmin.from("earn_updates").select("*").order("created_at", { ascending: false }).limit(1000)
      ]);
      setPeople(Object.fromEntries((p.data || []).map((x) => [x.id, x])));
      setBanks(Object.fromEntries((b.data || []).map((x) => [x.user_id, x])));
      const byPost = {};
      (u.data || []).forEach((x) => (byPost[x.submission_id] ||= []).push(x));
      setUpdates(byPost);
      const failed = b.error || u.error;
      if (failed) setMsg(`bank details / post updates didn't load: ${failed.message}`);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function decide(id, status, adminNote = null) {
    setBusy(id);
    setMsg("");
    // goes through api/_earnReview.js so the creator is emailed the outcome
    const { error } = await callAdminApi({ op: "earn_decide", id, decision: status, note: adminNote });
    setBusy(null);
    if (error) return setMsg(error.message);
    setNoteFor(null);
    setNote("");
    load();
  }

  const askNote = (id, status) => {
    setNoteFor({ id, status });
    setNote("");
  };

  const counts = { review: 0, approved: 0, rejected: 0, declined: 0 };
  (rows || []).forEach((r) => (counts[r.status] = (counts[r.status] || 0) + 1));
  counts.all = rows?.length || 0;
  const list = (rows || []).filter((r) => filter === "all" || r.status === filter);

  return (
    <section className="rounded-2xl p-5" style={card}>
      <h2 className="text-white font-bold text-base mb-1">Earn with evolve submissions</h2>
      <p className="text-xs mb-4" style={label}>
        Posts sent in from the app for approval. The creator is emailed your decision and note. You can also decide straight from the content@ email. Links and reach added later, and where to send the reward, show on the same card.
      </p>
      <Filter value={filter} onChange={setFilter} labels={EARN_LABEL} counts={counts} />
      {msg && <p className="text-xs text-red-400 mb-3">{msg}</p>}
      {rows === null ? (
        <p className="text-xs" style={label}>loading…</p>
      ) : list.length === 0 ? (
        <p className="text-xs" style={label}>nothing here.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((r) => (
            <div key={r.id} className="rounded-xl p-4" style={inputStyle}>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-white text-sm font-bold">{people[r.user_id]?.name || "—"}</span>
                <Pill status={r.status} labels={EARN_LABEL} colors={EARN_COLOR} />
                {updates[r.id] && (
                  <span className="text-[10px] font-bold uppercase rounded-full px-2 py-0.5" style={{ background: `${Y}22`, color: Y }}>
                    {updates[r.id].length} update{updates[r.id].length > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <p className="text-xs text-white/50">
                {people[r.user_id]?.email} · {r.platform} · {r.format} · sent {fmt(r.created_at)}
              </p>
              {r.caption && <p className="text-xs text-white/80 mt-2 whitespace-pre-line">{r.caption}</p>}
              <div className="flex flex-wrap gap-3 mt-2">
                {[["video", r.video_url], ["draft", r.draft_url], ["pdf", r.pdf_url]].map(([k, v]) =>
                  v ? (
                    <a key={k} href={href(v)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold underline" style={{ color: Y }}>
                      {k} ↗
                    </a>
                  ) : null
                )}
              </div>
              {r.image_urls?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {r.image_urls.map((u) => (
                    <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                      <img src={u} alt="" className="w-16 h-20 object-cover rounded-md" />
                    </a>
                  ))}
                </div>
              )}
              {r.admin_note && <p className="text-xs text-white/60 mt-2">note: {r.admin_note}</p>}
              <PostUpdates list={updates[r.id]} />
              <BankBox b={banks[r.user_id]} />
              {noteFor?.id === r.id ? (
                <div className="mt-3">
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                    placeholder={noteFor.status === "declined" ? "Why isn’t it approved? (the user sees this)" : "What should they change? (the user sees this)"}
                    className="w-full text-sm text-white rounded-lg px-3 py-2 outline-none"
                    style={inputStyle}
                  />
                  <div className="flex gap-2 mt-2">
                    <button type="button" disabled={!note.trim() || busy === r.id} onClick={() => decide(r.id, noteFor.status, note.trim())} className="text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-40" style={{ background: EARN_COLOR[noteFor.status], color: "#fff" }}>
                      {noteFor.status === "declined" ? "reject with this reason" : "ask for changes"}
                    </button>
                    <button type="button" onClick={() => setNoteFor(null)} className="text-xs rounded-lg px-3 py-2" style={{ color: "#aaa" }}>
                      cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 pt-3" style={{ borderTop: "1px solid #262626" }}>
                  <div className="flex gap-2">
                    {r.status !== "approved" && (
                      <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, "approved")} className="h-8 min-w-[88px] px-4 text-xs font-bold rounded-lg transition hover:brightness-110 disabled:opacity-40" style={{ background: "#22c55e", color: "#000" }}>
                        {busy === r.id ? "Saving…" : "Approve"}
                      </button>
                    )}
                    {r.status !== "declined" && (
                      <button type="button" disabled={busy === r.id} onClick={() => askNote(r.id, "declined")} className="h-8 min-w-[88px] px-4 text-xs font-bold rounded-lg transition hover:bg-red-500/10 disabled:opacity-40" style={{ border: "1px solid #ef444480", color: "#f87171" }}>
                        Reject
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-4 mt-1.5">
                    {r.status !== "rejected" && (
                      <button type="button" disabled={busy === r.id} onClick={() => askNote(r.id, "rejected")} className="py-1 text-xs font-medium text-white/60 underline decoration-white/25 underline-offset-4 transition hover:text-white hover:decoration-white disabled:opacity-40">
                        Needs changes
                      </button>
                    )}
                    {r.status !== "review" && (
                      <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, "review")} className="py-1 text-xs font-medium text-white/60 underline decoration-white/25 underline-offset-4 transition hover:text-white hover:decoration-white disabled:opacity-40">
                        Move back to review
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
