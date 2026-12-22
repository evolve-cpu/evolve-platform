import { useEffect, useState } from "react";
import { supabaseAdmin } from "../../supabaseAdminClient";

/* Admin → "companies" (evolve for companies, corporate_app.sql):
     1. intro requests — companies asking to meet a talent-pool designer.
        'on_hold' waits for the company's verification; 'new' is yours to
        pass on: write to the designer, then record their answer here.
     2. companies — who signed up, their booked verification call, and the
        switch that marks them verified (held intro requests then move to 'new').
   Writes go through supabaseAdmin (service role), which the
   protect_company_fields trigger requires for verification. */

const Y = "#FFD007";
const card = { backgroundColor: "#111", border: "1px solid #262626" };
const STATUS = {
  on_hold: ["waiting on verification", "#888"],
  new: ["to pass on", Y],
  passed_on: ["passed on", "#a35bfb"],
  accepted: ["accepted", "#22c55e"],
  declined: ["declined", "#ef4444"]
};
const VER = { none: ["not verified", "#888"], booked: ["call booked", Y], verified: ["verified", "#22c55e"] };

function fmt(dt) {
  if (!dt) return "—";
  return new Date(dt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
const href = (v) => (/^https?:/i.test(v || "") ? v : `https://${v}`);
const Pill = ([text, color]) => (
  <span className="text-[10px] font-bold uppercase rounded-full px-2 py-0.5" style={{ background: `${color}22`, color }}>
    {text}
  </span>
);

export default function CompaniesTab() {
  const [intros, setIntros] = useState(null);
  const [companies, setCompanies] = useState(null);
  const [filter, setFilter] = useState("new");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  async function load() {
    setMsg("");
    const [{ data: rq, error: e1 }, { data: cos, error: e2 }] = await Promise.all([
      supabaseAdmin
        .from("company_intro_requests")
        .select("id, kind, message, status, admin_note, created_at, decided_at, company_id, designer_id, requested_by")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("companies")
        .select("id, name, website, team_size, about, verification_status, verification_slot_id, verified_at, created_at")
        .order("created_at", { ascending: false })
    ]);
    if (e1 || e2) {
      setMsg(`couldn't load: ${(e1 || e2).message} (has corporate_app.sql run?)`);
      setIntros([]);
      setCompanies([]);
      return;
    }
    const coIds = (cos || []).map((c) => c.id);
    const slotIds = (cos || []).map((c) => c.verification_slot_id).filter(Boolean);
    const designerIds = [...new Set((rq || []).map((r) => r.designer_id))];
    const [{ data: members }, { data: slots }, { data: designers }] = await Promise.all([
      coIds.length ? supabaseAdmin.from("company_members").select("company_id, full_name, job_title, email").in("company_id", coIds) : { data: [] },
      slotIds.length ? supabaseAdmin.from("verification_slots").select("id, starts_at").in("id", slotIds) : { data: [] },
      designerIds.length ? supabaseAdmin.from("profiles").select("id, name, email, username, phone").in("id", designerIds) : { data: [] }
    ]);
    const slotAt = Object.fromEntries((slots || []).map((s) => [s.id, s.starts_at]));
    const byCo = {};
    (members || []).forEach((m) => (byCo[m.company_id] = [...(byCo[m.company_id] || []), m]));
    const coMap = {};
    const full = (cos || []).map((c) => (coMap[c.id] = { ...c, members: byCo[c.id] || [], call_at: slotAt[c.verification_slot_id] }));
    const dMap = Object.fromEntries((designers || []).map((d) => [d.id, d]));
    setCompanies(full);
    setIntros((rq || []).map((r) => ({ ...r, company: coMap[r.company_id], designer: dMap[r.designer_id] })));
  }

  useEffect(() => {
    load();
  }, []);

  async function setIntro(r, status) {
    const note = status === "declined" || status === "accepted" ? window.prompt("note (optional)", r.admin_note || "") : r.admin_note;
    if (note === null) return;
    setBusy(r.id);
    const { error } = await supabaseAdmin
      .from("company_intro_requests")
      .update({ status, admin_note: note || null, decided_at: ["accepted", "declined"].includes(status) ? new Date().toISOString() : null })
      .eq("id", r.id);
    setBusy("");
    if (error) return setMsg(error.message);
    load();
  }

  async function setVerified(c, on) {
    if (on && !window.confirm(`Mark ${c.name} as verified? Their held intro requests move to "to pass on".`)) return;
    setBusy(c.id);
    const { error } = await supabaseAdmin
      .from("companies")
      .update(on ? { verification_status: "verified", verified_at: new Date().toISOString() } : { verification_status: c.verification_slot_id ? "booked" : "none", verified_at: null })
      .eq("id", c.id);
    setBusy("");
    if (error) return setMsg(error.message);
    load();
  }

  const counts = {};
  (intros || []).forEach((r) => (counts[r.status] = (counts[r.status] || 0) + 1));
  const shown = (intros || []).filter((r) => filter === "all" || r.status === filter);

  return (
    <div className="space-y-8">
      {msg && <p className="text-sm" style={{ color: "#ef4444" }}>{msg}</p>}

      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold">intro requests</h2>
          <button type="button" onClick={load} className="text-xs" style={{ color: Y }}>
            refresh
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {[...Object.keys(STATUS), "all"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className="text-[11px] font-bold rounded-full px-3 py-1"
              style={filter === s ? { background: Y, color: "#000" } : { border: "1px solid #333", color: "#aaa" }}
            >
              {s === "all" ? "all" : STATUS[s][0]} {s !== "all" && counts[s] ? `(${counts[s]})` : ""}
            </button>
          ))}
        </div>
        {intros === null ? (
          <p className="text-sm text-white/50">loading…</p>
        ) : !shown.length ? (
          <p className="text-sm text-white/50">nothing here</p>
        ) : (
          <div className="space-y-3">
            {shown.map((r) => (
              <div key={r.id} className="rounded-xl p-4" style={card}>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  {Pill(STATUS[r.status])}
                  <span className="text-[11px] text-white/50">{r.kind} · {fmt(r.created_at)}</span>
                </div>
                <p className="text-sm">
                  <b>{r.company?.name || "?"}</b>
                  {r.company?.members?.[0] && (
                    <span className="text-white/60">
                      {" "}· {r.company.members[0].full_name} ({r.company.members[0].job_title}) · {r.company.members[0].email}
                    </span>
                  )}
                </p>
                <p className="text-sm">
                  → <b>{r.designer?.name || "?"}</b>
                  <span className="text-white/60">
                    {" "}· {r.designer?.email}
                    {r.designer?.phone ? ` · ${r.designer.phone}` : ""}
                  </span>
                  {r.designer?.username && (
                    <a className="ml-2 text-xs underline" style={{ color: Y }} href={`/p/${r.designer.username}`} target="_blank" rel="noreferrer">
                      profile
                    </a>
                  )}
                </p>
                <p className="text-sm text-white/80 mt-2 whitespace-pre-line rounded-lg p-3" style={{ background: "#0d0d0d" }}>
                  {r.message}
                </p>
                {r.admin_note && <p className="text-xs text-white/60 mt-2">note: {r.admin_note}</p>}
                <div className="flex flex-wrap gap-2 mt-3">
                  {r.status === "new" && (
                    <button type="button" disabled={busy === r.id} onClick={() => setIntro(r, "passed_on")} className="text-xs font-bold rounded-lg px-3 py-1.5" style={{ background: Y, color: "#000" }}>
                      mark passed on
                    </button>
                  )}
                  {["new", "passed_on"].includes(r.status) && (
                    <>
                      <button type="button" disabled={busy === r.id} onClick={() => setIntro(r, "accepted")} className="text-xs font-bold rounded-lg px-3 py-1.5" style={{ border: "1px solid #22c55e", color: "#22c55e" }}>
                        designer said yes
                      </button>
                      <button type="button" disabled={busy === r.id} onClick={() => setIntro(r, "declined")} className="text-xs font-bold rounded-lg px-3 py-1.5" style={{ border: "1px solid #ef4444", color: "#ef4444" }}>
                        designer said no
                      </button>
                    </>
                  )}
                  {["accepted", "declined"].includes(r.status) && (
                    <button type="button" disabled={busy === r.id} onClick={() => setIntro(r, "passed_on")} className="text-xs rounded-lg px-3 py-1.5" style={{ border: "1px solid #333", color: "#aaa" }}>
                      reopen
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-bold mb-3">companies ({companies?.length ?? "…"})</h2>
        {companies?.length === 0 && <p className="text-sm text-white/50">no companies yet</p>}
        <div className="space-y-3">
          {(companies || []).map((c) => (
            <div key={c.id} className="rounded-xl p-4" style={card}>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <b>{c.name}</b>
                {Pill(VER[c.verification_status])}
                {c.website && (
                  <a className="text-xs underline text-white/60" href={href(c.website)} target="_blank" rel="noreferrer">
                    {c.website}
                  </a>
                )}
                <span className="text-[11px] text-white/40">{c.team_size || "size —"} · joined {fmt(c.created_at)}</span>
              </div>
              {c.members.map((m) => (
                <p key={m.email} className="text-sm text-white/70">
                  {m.full_name || "—"} · {m.job_title || "—"} · {m.email}
                </p>
              ))}
              {c.call_at && c.verification_status === "booked" && <p className="text-sm mt-1" style={{ color: Y }}>verification call: {fmt(c.call_at)}</p>}
              {c.verified_at && <p className="text-xs text-white/50 mt-1">verified {fmt(c.verified_at)}</p>}
              <div className="mt-3">
                {c.verification_status === "verified" ? (
                  <button type="button" disabled={busy === c.id} onClick={() => setVerified(c, false)} className="text-xs rounded-lg px-3 py-1.5" style={{ border: "1px solid #333", color: "#aaa" }}>
                    undo verification
                  </button>
                ) : (
                  <button type="button" disabled={busy === c.id} onClick={() => setVerified(c, true)} className="text-xs font-bold rounded-lg px-3 py-1.5" style={{ background: "#22c55e", color: "#000" }}>
                    mark verified
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
