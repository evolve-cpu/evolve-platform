import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { callAdminApi } from "../supabaseAdminClient";

/* /earn-review/:id?t=<token>&d=approve|changes
   Opened from the Approve / Needs changes buttons in the "post for
   approval" email to content@. No sign-in: the secret token in the link
   is the permission (api/_earnReview.js). Nothing happens on open (email
   scanners click every link): the decision needs a press here. The
   creator is emailed the outcome. */

const Y = "#FFD007";
const STATUS = { review: ["Under review", "#FFC021"], approved: ["Approved", "#47D764"], rejected: ["Needs changes", "#FF355B"] };

export default function EarnReview() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const token = params.get("t") || "";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState(params.get("d") === "changes" ? "changes" : "approve");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    callAdminApi({ op: "earn_review", id, token }).then((r) => {
      if (r.error) setError(r.error.message || "This link isn't valid.");
      else setData(r);
    });
  }, [id, token]);

  async function decide() {
    setBusy(true);
    setError("");
    const r = await callAdminApi({ op: "earn_review", action: "decide", id, token, decision: mode === "approve" ? "approved" : "rejected", note });
    setBusy(false);
    if (r.error) return setError(r.error.message || "Couldn't save that. Try again.");
    setDone(r.submission.status);
    setData((d) => ({ ...d, submission: r.submission }));
  }

  const s = data?.submission;
  const [stLabel, stColor] = STATUS[s?.status] || ["", "#999"];

  return (
    <div style={{ minHeight: "100vh", background: "#161616", color: "#fff", padding: "120px 20px 80px", fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 620, margin: "0 auto" }}>
        <p style={{ margin: 0, color: "#9a9a9a", fontSize: 13, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>Earn with evolve · review</p>

        {!data && !error && <p style={{ color: "#9a9a9a", marginTop: 24 }}>Loading…</p>}
        {error && !data && <p style={{ color: "#FF355B", marginTop: 24 }}>{error}</p>}

        {s && (
          <>
            <h1 style={{ margin: "8px 0 6px", fontSize: 34, lineHeight: "38px", fontWeight: 800, letterSpacing: "-1px" }}>{data.label}</h1>
            <p style={{ margin: "0 0 20px", color: "#9a9a9a", fontSize: 15 }}>
              by {data.creator?.name || "a creator"} {data.creator?.email ? `(${data.creator.email})` : ""} · sent{" "}
              {new Date(s.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
              {" · "}
              <b style={{ color: stColor }}>{stLabel}</b>
            </p>

            <div style={{ padding: 20, borderRadius: 20, background: "#232325", border: "1px solid rgba(255,255,255,.08)", marginBottom: 20 }}>
              {s.image_urls?.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(110px,1fr))", gap: 10, marginBottom: 16 }}>
                  {s.image_urls.map((u) => (
                    <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                      <img src={u} alt="" style={{ width: "100%", aspectRatio: "4/5", objectFit: "cover", borderRadius: 12, display: "block" }} />
                    </a>
                  ))}
                </div>
              )}
              {[["Video", s.video_url], ["Draft", s.draft_url], ["PDF", s.pdf_url]].map(([k, v]) =>
                v ? (
                  <p key={k} style={{ margin: "0 0 10px", fontSize: 14, wordBreak: "break-all" }}>
                    <b>{k}: </b>
                    <a href={v} target="_blank" rel="noopener noreferrer" style={{ color: Y }}>{v}</a>
                  </p>
                ) : null
              )}
              {s.caption && <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "#d6d6d9", whiteSpace: "pre-wrap" }}>{s.caption}</p>}
              {s.admin_note && <p style={{ margin: "14px 0 0", fontSize: 14, color: "#9a9a9a" }}>Last note: {s.admin_note}</p>}
            </div>

            {done ? (
              <div style={{ padding: 20, borderRadius: 20, background: done === "approved" ? "rgba(71,215,100,.12)" : "rgba(255,53,91,.12)" }}>
                <b style={{ fontSize: 18 }}>{done === "approved" ? "Approved ✓" : "Changes requested ✓"}</b>
                <p style={{ margin: "6px 0 0", color: "#cfcfcf" }}>The creator has been emailed. You can close this page.</p>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                  {[["approve", "Approve", "#16a34a"], ["changes", "Needs changes", "#dc2626"]].map(([k, l, c]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setMode(k)}
                      style={{ flex: 1, padding: "12px 16px", borderRadius: 12, border: `2px solid ${mode === k ? c : "rgba(255,255,255,.14)"}`, background: mode === k ? `${c}22` : "none", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <label style={{ display: "block", marginBottom: 8, fontSize: 14, fontWeight: 700 }}>
                  {mode === "approve" ? "Note for the creator (optional)" : "What should they change? (sent to the creator)"}
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={5}
                  placeholder={mode === "approve" ? "Anything to add when you approve it" : "Be specific, so they know exactly what to fix"}
                  style={{ width: "100%", padding: "12px 14px", borderRadius: 12, border: "1px solid rgba(255,255,255,.14)", background: "#1c1c1e", color: "#fff", fontSize: 15, fontFamily: "inherit", resize: "vertical", outline: "none", boxSizing: "border-box" }}
                />
                {error && <p style={{ color: "#FF355B", fontSize: 14 }}>{error}</p>}
                <button
                  type="button"
                  disabled={busy || (mode === "changes" && !note.trim())}
                  onClick={decide}
                  style={{ width: "100%", marginTop: 14, padding: 16, borderRadius: 14, border: 0, background: Y, color: "#161616", fontWeight: 800, fontSize: 16, cursor: "pointer", opacity: busy || (mode === "changes" && !note.trim()) ? 0.4 : 1 }}
                >
                  {busy ? "Saving…" : mode === "approve" ? "Approve and email the creator" : "Send changes to the creator"}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
