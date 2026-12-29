import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DEV_TOOLS, resetDevFlags, setDevFlag, useDevFlags } from "./devFlags";

/* Localhost-only "Test flows" panel. Every switch is a front-end
   override (see devFlags.js): nothing here writes to the database. */

const GROUPS = [
  ["pool", "Talent pool", [[null, "Real"], ["none", "Not applied"], ["review", "Under review"], ["approved", "Approved"], ["rejected", "Not approved"]]],
  ["ai", "AI profile", [[null, "Real"], ["on", "On"], ["off", "Off"]]],
  ["earn", "Earn program", [[null, "Real"], ["out", "Not joined"], ["in", "Joined"]]],
  ["earnPost", "Earn post", [[null, "Real"], ["none", "Nothing sent"], ["review", "Under review"], ["approved", "Approved"], ["rejected", "Needs changes"], ["declined", "Not approved"]]],
  ["bank", "Bank details", [[null, "Real"], ["none", "Not added"], ["added", "Added"]]]
];

const s = {
  wrap: { position: "fixed", left: 12, bottom: 76, zIndex: 9999, fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#fff" },
  toggle: { padding: "7px 12px", borderRadius: 10, border: "1px dashed rgba(255,255,255,.35)", background: "rgba(22,22,22,.92)", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" },
  body: { width: 230, maxHeight: "70vh", overflowY: "auto", marginBottom: 8, padding: 12, borderRadius: 14, border: "1px dashed rgba(255,255,255,.3)", background: "rgba(22,22,22,.97)", boxShadow: "0 12px 40px rgba(0,0,0,.5)" },
  label: { margin: "10px 0 5px", color: "#9a9a9a", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em" },
  row: { display: "flex", flexWrap: "wrap", gap: 5 },
  btn: (on) => ({ padding: "5px 9px", borderRadius: 8, border: `1px solid ${on ? "#FFD007" : "rgba(255,255,255,.18)"}`, background: on ? "#FFD007" : "none", color: on ? "#161616" : "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }),
  wide: { display: "block", width: "100%", marginTop: 6, padding: "7px 9px", borderRadius: 8, border: "1px solid rgba(255,255,255,.18)", background: "none", color: "#fff", fontSize: 11.5, fontWeight: 700, textAlign: "left", cursor: "pointer" }
};

export default function DevPanel({ user }) {
  const flags = useDevFlags();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  if (!DEV_TOOLS) return null;
  const active = Object.keys(flags).filter((k) => !["tour", "welcome"].includes(k)).length;

  return (
    <div style={s.wrap}>
      {open && (
        <div style={s.body}>
          <b style={{ fontSize: 13 }}>Test flows</b>
          <p style={{ margin: "4px 0 0", color: "#9a9a9a", lineHeight: 1.4 }}>Localhost only. Changes what you see here, not the database.</p>
          {GROUPS.map(([k, label, opts]) => (
            <div key={k}>
              <p style={s.label}>{label}</p>
              <div style={s.row}>
                {opts.map(([v, l]) => (
                  <button key={l} type="button" style={s.btn((flags[k] ?? null) === v)} onClick={() => setDevFlag(k, v)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <p style={s.label}>Replay</p>
          <button type="button" style={s.wide} onClick={() => setDevFlag("welcome", true)}>
            Welcome screen (Studying / Working)
          </button>
          <button
            type="button"
            style={s.wide}
            onClick={() => {
              try {
                localStorage.removeItem(`evolve_pool_celebrated_${user?.id}`);
              } catch {
                /* ignore */
              }
              setDevFlag("pool", null);
              setTimeout(() => setDevFlag("pool", "approved"), 50);
            }}
          >
            Talent pool “you’re in” celebration
          </button>
          <button type="button" style={s.wide} onClick={() => setDevFlag("tour", Date.now())}>
            Earn welcome + tour (open Earn)
          </button>
          <button
            type="button"
            style={s.wide}
            onClick={() => {
              setDevFlag("earnPost", "approved");
              setDevFlag("bank", "none");
              navigate("/app/earn?post=test-1");
            }}
          >
            Approved post, no bank details yet
          </button>
          <p style={s.label}>Go to</p>
          <div style={s.row}>
            {[["Earn", "/app/earn"], ["Challenges", "/app/challenges"], ["Past", "/app/challenges?tab=past"], ["Settings", "/app/settings"]].map(([l, to]) => (
              <button key={l} type="button" style={s.btn(false)} onClick={() => navigate(to)}>
                {l}
              </button>
            ))}
          </div>
          <button type="button" style={{ ...s.wide, color: "#FF355B" }} onClick={resetDevFlags}>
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
