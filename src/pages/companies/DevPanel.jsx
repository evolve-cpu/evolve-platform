import { useState } from "react";
import { DEV_TOOLS, resetCoFlags, setCoFlag, useCoFlags } from "./devFlags";

/* Localhost-only "Test flows" panel for evolve for companies. Every switch
   is a front-end override (see devFlags.js): nothing here writes to the
   database. Same look as src/components/platform/DevPanel.jsx. */

const GROUPS = [
  ["ver", "Company verification", [[null, "Real"], ["none", "Not verified"], ["booked", "Call booked"], ["verified", "Verified"]]],
  ["net", "Network designers", [[null, "Real"], ["sample", "Sample (10)"], ["empty", "Empty"]]],
  ["ev", "Events", [[null, "Real"], ["sample", "Sample"], ["empty", "Empty"]]],
  ["slots", "Verification call times", [[null, "Real"], ["sample", "Sample"], ["none", "None open"]]],
  ["about", "About card", [[null, "Real"], ["drafting", "AI drafting"], ["ai", "AI drafted"], ["empty", "Empty"]]],
  [
    "intro",
    "Intro request status",
    [[null, "Real"], ["on_hold", "On hold"], ["new", "Requested"], ["passed_on", "Passed on"], ["accepted", "Accepted"], ["declined", "Declined"]]
  ]
];

const s = {
  body: { width: 250, maxHeight: "70vh", overflowY: "auto", marginBottom: 8, padding: 12, borderRadius: 14, border: "1px dashed rgba(255,255,255,.3)", background: "rgba(22,22,22,.97)", boxShadow: "0 12px 40px rgba(0,0,0,.5)" },
  toggle: { padding: "7px 12px", borderRadius: 10, border: "1px dashed rgba(255,255,255,.35)", background: "rgba(22,22,22,.92)", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" },
  label: { margin: "10px 0 5px", color: "#9a9a9a", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em" },
  row: { display: "flex", flexWrap: "wrap", gap: 5 },
  btn: (on) => ({ padding: "5px 9px", borderRadius: 8, border: `1px solid ${on ? "#FFD007" : "rgba(255,255,255,.18)"}`, background: on ? "#FFD007" : "none", color: on ? "#161616" : "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }),
  wide: { display: "block", width: "100%", marginTop: 6, padding: "7px 9px", borderRadius: 8, border: "1px solid rgba(255,255,255,.18)", background: "none", color: "#fff", fontSize: 11.5, fontWeight: 700, textAlign: "left", cursor: "pointer" }
};

export default function CoDevPanel({ companyId }) {
  const flags = useCoFlags();
  const [open, setOpen] = useState(false);
  if (!DEV_TOOLS) return null;
  const active = Object.keys(flags).length;

  return (
    <div className="cx-dev">
      {open && (
        <div style={s.body}>
          <b style={{ fontSize: 13 }}>Test flows · companies</b>
          <p style={{ margin: "4px 0 0", color: "#9a9a9a", lineHeight: 1.4 }}>
            Localhost only. Changes what you see here, not the database. Hearts, intros, spots and calls on sample data stay in this browser.
          </p>
          {GROUPS.map(([k, label, opts]) => (
            <div key={k}>
              <p style={s.label}>{label}</p>
              <div style={s.row}>
                {opts.map(([v, l]) => (
                  <button key={l} type="button" style={s.btn((flags[k] ?? null) === v)} onClick={() => setCoFlag(k, v)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <p style={s.label}>Replay</p>
          <button type="button" style={s.wide} onClick={() => setCoFlag("setup", true)}>
            Setup screens (name → company)
          </button>
          <button
            type="button"
            style={s.wide}
            onClick={() => {
              setCoFlag("about", "drafting");
              setTimeout(() => setCoFlag("about", "ai"), 1800);
            }}
          >
            AI “About” drafting (skeleton → text)
          </button>
          <button
            type="button"
            style={s.wide}
            onClick={() => {
              try {
                localStorage.removeItem(`cx_about_tried_${companyId}`);
              } catch {
                /* ignore */
              }
              window.location.reload();
            }}
          >
            Real AI draft again (needs empty About)
          </button>
          <button
            type="button"
            style={s.wide}
            onClick={() => {
              resetCoFlags();
              setCoFlag("net", "sample");
              setCoFlag("ev", "sample");
              setCoFlag("slots", "sample");
              setCoFlag("ver", "none");
            }}
          >
            Full demo: sample everything, not verified
          </button>
          <button type="button" style={{ ...s.wide, color: "#FF355B" }} onClick={resetCoFlags}>
            Reset everything to real
          </button>
        </div>
      )}
      <button type="button" style={s.toggle} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        🧪 Test flows{active ? ` (${active})` : ""}
      </button>
    </div>
  );
}
