import { useEffect, useState } from "react";
import { supabaseAdmin, callAdminApi } from "../../supabaseAdminClient";

/* Admin → "talent pool & platform" → Add candidates.
   For people who emailed about a job or internship: creates their account
   with portfolio + resume attached, then invites them. They stay out of the
   pool until they sign in and tap "Join the pool" themselves.
   Server side: api/_talentCandidates.js. Table: talent_candidates.sql. */

const Y = "#FFD007";
const card = { backgroundColor: "#111", border: "1px solid #262626" };
const inputStyle = { backgroundColor: "#0d0d0d", border: "1px solid #262626" };
const muted = { color: "#777" };
const fieldClass = "w-full text-sm text-white rounded-lg px-3 py-2 outline-none";
const ACCEPT = { portfolio: ".pdf,.ppt,.pptx,.odp,.zip", resume: ".pdf,.doc,.docx" };
const KINDS = ["portfolio", "resume"];
const MAX_MB = 50;
const BUCKET = "portfolio-files";
const EMPTY = {
  name: "", email: "", portfolio_link: "", resume_link: "", career_stage: "",
  school_name: "", stream: "", designation: "", company: "", location: ""
};

const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const sourceOf = (p, k) => p[`${k}_link`] || p[`${k}_file_url`];

async function uploadFiles(files) {
  const urls = {};
  const paths = [];
  const folder = `candidates/${crypto.randomUUID()}`;
  try {
    for (const k of KINDS) {
      const file = files[k];
      if (!file) continue;
      if (file.size > MAX_MB * 1024 * 1024) throw new Error(`the ${k} is over ${MAX_MB} MB`);
      const path = `${folder}/${k}-${Date.now()}.${file.name.split(".").pop().toLowerCase()}`;
      const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, file);
      if (error) throw new Error(`${k} upload failed: ${error.message}`);
      paths.push(path);
      urls[`${k}_file_url`] = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }
  } catch (err) {
    if (paths.length) await supabaseAdmin.storage.from(BUCKET).remove(paths);
    throw err;
  }
  return urls;
}

async function save(person, files = {}) {
  const urls = await uploadFiles(files);
  const r = await callAdminApi({ op: "candidate_save", ...person, ...urls });
  if (r.error) throw new Error(r.error.message);
  return r;
}

function savedNote(r) {
  if (r.in_pool) return "already in the talent pool, no invite needed";
  if (r.kept.length) return `already on evolve, kept their own ${r.kept.join(" and ")}`;
  return r.created ? "profile created" : "saved";
}

// One person per line, straight from a sheet or typed with commas:
// name, email, portfolio link, resume link
function parseRows(text) {
  return text
    .split("\n")
    .map((line) => line.split(line.includes("\t") ? "\t" : ",").map((c) => c.trim()))
    .filter((c) => c[1]?.includes("@"))
    .map(([name, email, portfolio_link = "", resume_link = ""]) => ({ name, email, portfolio_link, resume_link }));
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold mb-1 block" style={muted}>{label}</span>
      {children}
    </label>
  );
}

function statusOf(c) {
  const p = c.profiles;
  if (p.talent_pool_status === "approved") return ["in the pool", "#22c55e"];
  if (c.account_created && p.trial_started_at) return ["signed in, not joined yet", "#60a5fa"];
  if (c.invited_at) return ["invited", Y];
  return ["not invited", "#999"];
}

export default function CandidatesSection() {
  const [form, setForm] = useState(EMPTY);
  const [files, setFiles] = useState({});
  const [formKey, setFormKey] = useState(0); // remount clears the file inputs
  const [bulk, setBulk] = useState(null); // null = one at a time
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null); // "save" | "invite-all" | user_id
  const [msg, setMsg] = useState(null); // { lines, error }

  async function load() {
    const { data, error } = await supabaseAdmin
      .from("talent_candidates")
      .select("*, profiles(name, email, talent_pool_status, trial_started_at, portfolio_link, portfolio_file_url, resume_link, resume_file_url)")
      .order("created_at", { ascending: false });
    if (error) setMsg({ lines: [`couldn't load candidates: ${error.message} (has talent_candidates.sql run?)`], error: true });
    setRows((data || []).filter((c) => c.profiles));
  }
  useEffect(() => {
    load();
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // runs one action with the shared busy / message handling
  async function run(key, action) {
    setBusy(key);
    setMsg(null);
    try {
      setMsg(await action());
    } catch (err) {
      setMsg({ lines: [err.message], error: true });
    }
    setBusy(null);
    load();
  }

  function addOne(e) {
    e.preventDefault();
    run("save", async () => {
      const r = await save(form, files);
      setForm(EMPTY);
      setFiles({});
      setFormKey((k) => k + 1);
      return { lines: [`${form.name}: ${savedNote(r)}`] };
    });
  }

  const bulkPeople = parseRows(bulk || "");
  function addMany() {
    run("save", async () => {
      const lines = [];
      let failed = false;
      for (const p of bulkPeople) {
        try {
          lines.push(`${p.email}: ${savedNote(await save(p))}`);
        } catch (err) {
          failed = true;
          lines.push(`${p.email}: ${err.message}`);
        }
      }
      if (!failed) setBulk("");
      return { lines, error: failed };
    });
  }

  function attach(c, kind, file) {
    if (!file) return;
    run(c.user_id, async () => {
      const r = await save({ email: c.profiles.email }, { [kind]: file });
      return { lines: [`${c.profiles.name}: ${r.kept.length ? savedNote(r) : `${kind} saved`}`] };
    });
  }

  function invite(list, key) {
    const who = list.map((c) => `${c.profiles.name} (${c.profiles.email})`).join("\n");
    if (!window.confirm(`Email an invite to:\n\n${who}`)) return;
    run(key, async () => {
      const lines = [];
      let failed = false;
      for (const c of list) {
        const r = await callAdminApi({ op: "candidate_invite", user_id: c.user_id });
        if (r.error) failed = true;
        lines.push(`${c.profiles.email}: ${r.error ? r.error.message : "invite sent"}`);
      }
      return { lines, error: failed };
    });
  }

  function remove(c) {
    const what = c.account_created && !c.profiles.trial_started_at ? "This deletes their profile, portfolio and resume." : "Their evolve account stays, they only leave this list.";
    if (!window.confirm(`Remove ${c.profiles.name}? ${what}`)) return;
    run(c.user_id, async () => {
      const r = await callAdminApi({ op: "candidate_remove", user_id: c.user_id });
      if (r.error) throw new Error(r.error.message);
      return { lines: [`${c.profiles.name}: ${r.account_deleted ? "profile deleted" : "removed from this list"}`] };
    });
  }

  const uninvited = (rows || []).filter((c) => !c.invited_at && !c.profiles.talent_pool_status);
  const input = (k, props) => <input value={form[k]} onChange={set(k)} className={fieldClass} style={inputStyle} {...props} />;

  return (
    <section className="rounded-2xl p-5" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="text-white font-bold text-base">Add candidates</h2>
        <button type="button" onClick={() => setBulk(bulk === null ? "" : null)} className="text-xs font-semibold underline" style={{ color: Y }}>
          {bulk === null ? "paste several people" : "add one person"}
        </button>
      </div>
      <p className="text-xs mb-4" style={muted}>
        For people who emailed about a job or internship. This creates their evolve profile, and nothing is emailed until you press invite. They enter the talent pool only after they sign in and tap “Join the pool”.
      </p>

      {bulk === null ? (
        <form key={formKey} onSubmit={addOne} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Full name">{input("name", { required: true })}</Field>
            <Field label="Email (they sign in with this)">{input("email", { type: "email", required: true })}</Field>
            {KINDS.map((k) => (
              <Field key={k} label={`${k === "portfolio" ? "Portfolio" : "Resume"}: file or link`}>
                <input
                  type="file"
                  accept={ACCEPT[k]}
                  onChange={(e) => setFiles((f) => ({ ...f, [k]: e.target.files?.[0] }))}
                  className="w-full text-xs text-white/70 mb-2"
                />
                {input(`${k}_link`, { placeholder: "https://", disabled: !!files[k], "aria-label": `${k} link` })}
              </Field>
            ))}
            <Field label="Student or working (optional, they’re asked if blank)">
              <select value={form.career_stage} onChange={set("career_stage")} className={fieldClass} style={inputStyle}>
                <option value="">not sure</option>
                <option value="student">student</option>
                <option value="working">working</option>
              </select>
            </Field>
            <Field label="Location (optional)">{input("location")}</Field>
            {form.career_stage === "student" && (
              <>
                <Field label="College (optional)">{input("school_name")}</Field>
                <Field label="Stream (optional)">{input("stream")}</Field>
              </>
            )}
            {form.career_stage === "working" && (
              <>
                <Field label="Job title (optional)">{input("designation")}</Field>
                <Field label="Company (optional)">{input("company")}</Field>
              </>
            )}
          </div>
          <button type="submit" disabled={!!busy} className="self-start text-sm font-bold rounded-lg px-5 py-2.5 disabled:opacity-40" style={{ background: Y, color: "#000" }}>
            {busy === "save" ? "creating…" : "create profile"}
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <Field label="One person per line: name, email, portfolio link, resume link. You can copy these four columns from a sheet.">
            <textarea rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} className={`${fieldClass} font-mono`} style={inputStyle} />
          </Field>
          <button type="button" onClick={addMany} disabled={!!busy || !bulkPeople.length} className="self-start text-sm font-bold rounded-lg px-5 py-2.5 disabled:opacity-40" style={{ background: Y, color: "#000" }}>
            {busy === "save" ? "creating…" : `create ${bulkPeople.length} ${bulkPeople.length === 1 ? "profile" : "profiles"}`}
          </button>
        </div>
      )}

      {msg && (
        <div className={`text-xs mt-3 ${msg.error ? "text-red-400" : "text-green-400"}`} role="status">
          {msg.lines.map((l) => <p key={l}>{l}</p>)}
        </div>
      )}

      {rows?.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-sm font-bold text-white">Candidates ({rows.length})</p>
            {uninvited.length > 1 && (
              <button type="button" disabled={!!busy} onClick={() => invite(uninvited, "invite-all")} className="text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-40" style={{ background: Y, color: "#000" }}>
                {busy === "invite-all" ? "sending…" : `invite all ${uninvited.length} not invited`}
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2">
            {rows.map((c) => {
              const p = c.profiles;
              const [status, color] = statusOf(c);
              return (
                <div key={c.user_id} className="rounded-xl p-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs" style={inputStyle}>
                  <div className="min-w-[180px]">
                    <p className="text-white text-sm font-semibold">{p.name || "no name"}</p>
                    <p className="text-white/50">{p.email}</p>
                  </div>
                  <span className="font-bold" style={{ color }}>
                    {status}
                    {c.invited_at && ` · emailed ${fmt(c.invited_at)}`}
                  </span>
                  {!c.account_created && <span style={muted}>was already on evolve</span>}
                  {KINDS.map((k) =>
                    sourceOf(p, k) ? (
                      <a key={k} href={sourceOf(p, k)} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: Y }}>{k} ↗</a>
                    ) : (
                      <label key={k} className="cursor-pointer underline text-red-400">
                        add {k}
                        <input type="file" accept={ACCEPT[k]} disabled={!!busy} className="sr-only" onChange={(e) => attach(c, k, e.target.files?.[0])} />
                      </label>
                    )
                  )}
                  <div className="ml-auto flex gap-3">
                    {p.talent_pool_status !== "approved" && (
                      <button type="button" disabled={!!busy} onClick={() => invite([c], c.user_id)} className="font-bold disabled:opacity-40" style={{ color: Y }}>
                        {busy === c.user_id ? "working…" : c.invited_at ? "resend invite" : "invite"}
                      </button>
                    )}
                    <button type="button" disabled={!!busy} onClick={() => remove(c)} className="text-red-400 disabled:opacity-40">remove</button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs mt-2" style={muted}>To fix a mistake before they sign in, add them again with the same email.</p>
        </div>
      )}
    </section>
  );
}
