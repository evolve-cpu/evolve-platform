import { useEffect, useState } from "react";
import { callAdminApi, supabaseAdmin } from "../../supabaseAdminClient";
import { downloadCSV } from "./csv";

/* Admin → "product updates": the team's log of what went live. Each entry is
   saved as a draft, then posted once to Discord by
   api/_productUpdatesDiscord.js. Table: supabase/migrations/product_updates.sql. */

const Y = "#FFD007";
const card = { backgroundColor: "#111", border: "1px solid #262626" };
const inputStyle = { backgroundColor: "#0d0d0d", border: "1px solid #262626" };
const muted = { color: "#888" };
const input = "w-full rounded-lg px-3 py-2 text-sm text-white outline-none";
const btn = "text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-40";

const KINDS = { feature: "New feature", improvement: "Improvement", fix: "Fix" };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
const when = (ts) => (ts ? new Date(ts).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "");

function Label({ text, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold mb-1 block" style={muted}>
        {text}
      </span>
      {children}
    </label>
  );
}

function UpdateForm({ initial, onDone, onCancel }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function save(post) {
    const row = {
      title: f.title.trim(),
      summary: f.summary.trim(),
      kind: f.kind,
      released_on: f.released_on,
      link: (f.link || "").trim() || null,
      updated_at: new Date().toISOString()
    };
    if (!row.title) return setError("Add a title first.");
    if (!row.released_on) return setError("Pick the date it went live.");
    if (row.link && !/^(\/|https?:\/\/)/i.test(row.link)) return setError("The link should start with / or https://");
    setBusy(true);
    setError("");
    const table = supabaseAdmin.from("product_updates");
    const { data, error: err } = await (f.id ? table.update(row).eq("id", f.id) : table.insert(row)).select().single();
    if (err) {
      setBusy(false);
      return setError(err.message);
    }
    if (!post) return onDone("Saved.");
    const res = await callAdminApi({ op: "product_update_post", id: data.id });
    if (!res.error) return onDone("Posted to Discord.");
    // it is saved: keep the id so trying again doesn't add a second copy
    setF((x) => ({ ...x, id: data.id }));
    setBusy(false);
    setError(`Saved as a draft, but not posted: ${res.error.message}`);
  }

  return (
    <form
      className="rounded-xl p-4 mb-4 flex flex-col gap-4"
      style={inputStyle}
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <Label text="Title *">
        <input className={input} style={inputStyle} value={f.title} onChange={set("title")} maxLength={200} placeholder="Swipe through example pictures on challenge pages" />
      </Label>
      <Label text="What changed">
        <textarea className={input} style={inputStyle} rows={4} value={f.summary} onChange={set("summary")} maxLength={3000} />
      </Label>
      <div className="grid gap-4 md:grid-cols-3">
        <Label text="Type">
          <select className={input} style={inputStyle} value={f.kind} onChange={set("kind")}>
            {Object.entries(KINDS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Went live on *">
          <input type="date" className={input} style={inputStyle} value={f.released_on} onChange={set("released_on")} />
        </Label>
        <Label text="Link (optional)">
          <input className={input} style={inputStyle} value={f.link || ""} onChange={set("link")} placeholder="/challenges or https://" />
        </Label>
      </div>
      {error && (
        <p className="text-xs text-red-400" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn} style={{ color: "#aaa" }} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btn} style={{ border: `1px solid ${Y}66`, color: Y }} disabled={busy}>
          {f.posted_at ? "Save" : "Save draft"}
        </button>
        {!f.posted_at && (
          <button type="button" className={btn} style={{ background: Y, color: "#000" }} disabled={busy} onClick={() => save(true)}>
            {busy ? "Working…" : "Save and post to Discord"}
          </button>
        )}
      </div>
      {f.posted_at && (
        <p className="text-xs" style={muted}>
          Already posted. Changes are saved here, but the Discord message stays as it was.
        </p>
      )}
    </form>
  );
}

export default function ProductUpdatesTab() {
  const [rows, setRows] = useState(null);
  const [editing, setEditing] = useState(null);
  const [posting, setPosting] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const { data, error: err } = await supabaseAdmin
      .from("product_updates")
      .select("*")
      .order("released_on", { ascending: false })
      .order("created_at", { ascending: false });
    if (err) setError(`Couldn't load updates: ${err.message}. Has supabase/migrations/product_updates.sql been run?`);
    setRows(data || []);
  }
  useEffect(() => {
    load();
  }, []);

  const start = (row) => {
    setNote("");
    setError("");
    setEditing(row);
  };

  async function post(u) {
    if (!window.confirm(`Post "${u.title}" to Discord now?`)) return;
    setPosting(u.id);
    setNote("");
    setError("");
    const res = await callAdminApi({ op: "product_update_post", id: u.id });
    setPosting(null);
    if (res.error) setError(`Not posted: ${res.error.message}`);
    else setNote("Posted to Discord.");
    load();
  }

  async function remove(u) {
    if (!window.confirm(`Delete "${u.title}" from the log? This can't be undone.${u.posted_at ? " The Discord message stays." : ""}`)) return;
    setNote("");
    setError("");
    const { error: err } = await supabaseAdmin.from("product_updates").delete().eq("id", u.id);
    if (err) return setError(err.message);
    load();
  }

  const exportCsv = () =>
    downloadCSV(
      `product-updates-${today()}.csv`,
      rows.map((u) => ({
        "Went live": u.released_on,
        Type: KINDS[u.kind],
        Title: u.title,
        "What changed": u.summary,
        Link: u.link,
        Status: u.posted_at ? "Posted" : "Draft",
        "Posted at (IST)": when(u.posted_at),
        "Posted by": u.posted_by
      }))
    );

  return (
    <section className="rounded-2xl p-5" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-white font-bold text-base">Product updates</h2>
          <p className="text-xs mt-1" style={muted}>
            What went live, for the team. Each update posts to Discord once.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={btn} style={{ border: "1px solid #333", color: "#aaa" }} disabled={!rows?.length} onClick={exportCsv}>
            ↓ csv
          </button>
          <button
            type="button"
            className={btn}
            style={{ background: Y, color: "#000" }}
            disabled={!!editing}
            onClick={() => start({ title: "", summary: "", kind: "feature", released_on: today(), link: "" })}
          >
            + new update
          </button>
        </div>
      </div>
      {note && <p className="text-xs mb-3" style={{ color: "#22c55e" }} role="status">{note}</p>}
      {error && <p className="text-xs text-red-400 mb-3" role="alert">{error}</p>}
      {editing && (
        <UpdateForm
          key={editing.id || "new"}
          initial={editing}
          onCancel={() => {
            setEditing(null);
            load();
          }}
          onDone={(m) => {
            setEditing(null);
            setNote(m);
            load();
          }}
        />
      )}
      {rows === null ? (
        <p className="text-xs" style={muted}>loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-xs" style={muted}>no updates yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((u) => (
            <div key={u.id} className="rounded-xl p-4 flex flex-wrap items-start gap-4" style={inputStyle}>
              <div className="flex-1 min-w-[220px]">
                <p className="text-white text-sm font-bold">{u.title}</p>
                <p className="text-xs mt-1" style={muted}>
                  {u.released_on} · {KINDS[u.kind]} ·{" "}
                  <span style={{ color: u.posted_at ? "#22c55e" : Y }}>{u.posted_at ? `posted ${when(u.posted_at)}` : "draft"}</span>
                </p>
                {u.summary && <p className="text-xs mt-2 whitespace-pre-line" style={{ color: "#bbb" }}>{u.summary}</p>}
                {u.link && (
                  <a href={u.link} target="_blank" rel="noopener noreferrer" className="text-xs mt-2 inline-block underline break-all" style={muted}>
                    {u.link}
                  </a>
                )}
              </div>
              {!editing && (
                <div className="flex gap-2">
                  {!u.posted_at && (
                    <button type="button" className={btn} style={{ background: Y, color: "#000" }} disabled={!!posting} onClick={() => post(u)}>
                      {posting === u.id ? "posting…" : "post to Discord"}
                    </button>
                  )}
                  <button type="button" className={btn} style={{ background: `${Y}22`, color: Y }} disabled={!!posting} onClick={() => start(u)}>
                    edit
                  </button>
                  <button type="button" className={btn} style={{ background: "#ef444422", color: "#ef4444" }} disabled={!!posting} onClick={() => remove(u)}>
                    delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
