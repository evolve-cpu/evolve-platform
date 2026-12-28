import { useEffect, useRef, useState } from "react";

/* Shared bits for the mobile platform redesign (MobilePlatform.jsx). */

const sv = (children, props = {}) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {children}
  </svg>
);

export const Icon = {
  arrow: (p) => sv(<path d="M5 12h14M13 6l6 6-6 6" />, { strokeWidth: 2.4, ...p }),
  back: (p) => sv(<path d="M15 6l-6 6 6 6" />, { strokeWidth: 2.4, ...p }),
  chev: (p) => sv(<path d="M9 6l6 6-6 6" />, { strokeWidth: 2.2, ...p }),
  close: (p) => sv(<path d="M6 6l12 12M18 6L6 18" />, { strokeWidth: 2.4, ...p }),
  check: (p) => sv(<path d="M5 13l4 4L19 7" />, { strokeWidth: 3.2, ...p }),
  menu: (p) => sv(<path d="M4 7h16M4 12h16M4 17h16" />, p),
  pen: (p) => sv(<><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" /></>, p),
  search: (p) => sv(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>, p),
  filter: (p) => sv(<path d="M4 6h16M7 12h10M10 18h4" />, p),
  upload: (p) => sv(<path d="M12 16V4M7 9l5-5 5 5M4 20h16" />, p),
  download: (p) => sv(<path d="M12 4v11M7 11l5 5 5-5M5 20h14" />, p),
  out: (p) => sv(<path d="M7 17L17 7M9 7h8v8" />, { strokeWidth: 2.4, ...p }),
  help: (p) => sv(<><circle cx="12" cy="12" r="9.5" /><path d="M9.3 9.2a2.8 2.8 0 015.4 1c0 1.9-2.7 2.3-2.7 3.9" /><path d="M12 17.4h.01" /></>, { strokeWidth: 1.9, ...p }),
  clock: (p) => sv(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>, { strokeWidth: 2.4, ...p }),
  alert: (p) => sv(<path d="M12 7v6M12 17h.01" />, { strokeWidth: 2.6, ...p }),
  camera: (p) => sv(<><path d="M3 8a2 2 0 012-2h2l2-2h6l2 2h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z" /><circle cx="12" cy="13" r="3.5" /></>, p),
  portfolio: (p) => sv(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" /></>, { strokeWidth: 1.8, ...p }),
  resume: (p) => sv(<><path d="M6 2h9l5 5v15H6a1 1 0 01-1-1V3a1 1 0 011-1z" /><path d="M14 2v6h6M9 13h7M9 17h7" /></>, { strokeWidth: 1.8, ...p }),
  user: (p) => sv(<><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>, { strokeWidth: 1.8, ...p }),
  cap: (p) => sv(<><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c3.5 3 8.5 3 12 0v-5" /></>, { strokeWidth: 1.8, ...p }),
  mail: (p) => sv(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>, { strokeWidth: 1.8, ...p }),
  phone: (p) => sv(<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" />, { strokeWidth: 1.8, ...p }),
  pin: (p) => sv(<><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></>, { strokeWidth: 1.8, ...p }),
  invoice: (p) => sv(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></>, p),
  card: (p) => sv(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>, p),
  logout: (p) => sv(<><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>, p),
  trash: (p) => sv(<><path d="M3 6h18" /><path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /><path d="M10 11v6M14 11v6" /></>, p),
  sparkle: (p) => sv(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />, p),
  // bottom nav
  navProfile: (p) => sv(<><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>, p),
  navEvents: (p) => sv(<><path d="M3 8.5a2.5 2.5 0 000 5V17a2 2 0 002 2h14a2 2 0 002-2v-3.5a2.5 2.5 0 000-5V7a2 2 0 00-2-2H5a2 2 0 00-2 2v1.5z" /><path d="M13 6v2M13 11v2M13 16v2" /></>, p),
  navCommunity: (p) => sv(<><circle cx="8" cy="9" r="3.2" /><circle cx="16.2" cy="9.6" r="2.6" /><path d="M2.5 20c.4-3.6 3-5.6 5.8-5.6 1.5 0 2.8.5 3.8 1.4M12.4 15.1c.9-.7 2-1.1 3.2-1.1 2.6 0 4.7 1.8 5.1 4.9" /></>, p),
  navEarn: (p) => sv(<><rect x="3" y="9" width="18" height="12" rx="2" /><path d="M3 13h18M12 9v12M12 9C9 9 7 8 7 6a2 2 0 012-2c2 0 3 3 3 5zm0 0c3 0 5-1 5-3a2 2 0 00-2-2c-2 0-3 3-3 5z" /></>, p),
  navChallenges: (p) => sv(<><path d="M8 4h8v5a4 4 0 01-8 0z" /><path d="M8 6H5a1 1 0 00-1 1c0 2.2 1.6 3.8 4 4M16 6h3a1 1 0 011 1c0 2.2-1.6 3.8-4 4M12 13v4M8.5 20h7M10 17h4" /></>, p),
  bank: (p) => sv(<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />, p),
  navNetwork: (p) => sv(<><circle cx="6" cy="6.5" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="12" cy="18" r="2.5" /><path d="M8.3 7.2l7.4.5M7.3 8.7l3.6 7M16.8 10.3l-3.6 5.8" /></>, p),
  briefcase: (p) => sv(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" /></>, { strokeWidth: 1.8, ...p })
};

export function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export function Avatar({ user, className = "", style }) {
  return (
    <span className={`evx-av ${className}`} style={style}>
      {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : initials(user?.name)}
    </span>
  );
}

/* "shravani.tilekar@gmail.com" → "Shravani" */
export function firstNameFromEmail(email) {
  const local = String(email || "").split("@")[0];
  const word = local.split(/[._\-+\d]+/).find(Boolean) || local;
  return word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : "";
}

/**
 * The name to greet someone with, and whether it's a guess. Email sign-ups
 * only give us an address, so their name is assumed from it (and the welcome
 * screen offers a pencil to fix it); Google / LinkedIn give a real name.
 */
export function greetingName(user) {
  const local = String(user?.email || "").split("@")[0];
  const name = String(user?.name || "").trim();
  if (!name || name === local) return { name: firstNameFromEmail(user?.email), assumed: true };
  const first = name.split(/\s+/)[0];
  return { name: first, assumed: user?.signup_method === "email" };
}

/** status line(s) under the name: student or working details */
export function roleLines(user) {
  const stage = user?.career_stage || (user?.role === "professional" ? "working" : user?.role === "student" ? "student" : null);
  if (stage === "working") {
    const job = [user.designation && user.designation !== "NA" ? user.designation : null, user.company].filter(Boolean).join(" at ");
    return ["Working professional", job].filter(Boolean);
  }
  if (stage === "student") {
    const study = [user.stream, user.school_name].filter(Boolean).join(", ");
    return [`Student${user.standard ? ` · ${user.standard}` : ""}`, study].filter(Boolean);
  }
  return [];
}

export function Sheet({ onClose, className = "", children, label }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose?.();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="evx-gate" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`evx-sheet ${className}`}>{children}</div>
    </div>
  );
}

export function SheetClose({ onClick, label = "Close" }) {
  return (
    <button type="button" className="evx-x" aria-label={label} onClick={onClick}>
      <Icon.close />
    </button>
  );
}

/** full-screen sub page with a back chevron (settings edit screens) */
export function FullPage({ title, onBack, children }) {
  // play the close animation (desktop: slide out to the right) before unmounting
  const [closing, setClosing] = useState(false);
  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => onBack?.(), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260);
  };
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  return (
    <>
      <div className={`evx-full-scrim${closing ? " closing" : ""}`} onClick={close} aria-hidden="true" />
      <div className={`evx-full evx${closing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="evx-head">
          <button type="button" className="evx-back" aria-label="Back" onClick={close}>
            <Icon.back />
          </button>
          <h2>{title}</h2>
        </div>
        {children}
      </div>
    </>
  );
}

/* Page title. Once it scrolls out of view a slim bar (back + title) slides
   in at the top, like the profile's mini header. `sub` is the grey line
   under the title. */
export function PageHead({ title, onBack, right, sub }) {
  const ref = useRef(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div className="evx-head" ref={ref}>
        {onBack && (
          <button type="button" className="evx-back" aria-label="Back" onClick={onBack}>
            <Icon.back />
          </button>
        )}
        <h2>{title}</h2>
        {right}
      </div>
      {sub && <p className="evx-sub">{sub}</p>}
      <div className={`evx-pagebar${stuck ? " on" : ""}`} aria-hidden={!stuck} inert={stuck ? undefined : ""}>
        {onBack && (
          <button type="button" aria-label="Back" onClick={onBack}>
            <Icon.back />
          </button>
        )}
        <b>{title}</b>
        {right && <span className="r">{right}</span>}
      </div>
    </>
  );
}

/** [the message to render, show(text)] — a short "saved" style message */
export function useToast() {
  const [text, setText] = useState("");
  const timer = useRef(null);
  const show = (t) => {
    setText(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(""), 2200);
  };
  const node = text ? (
    <div className="evx-toast" role="status">
      {text}
    </div>
  ) : null;
  return [node, show];
}

export function Confirm({ title, text, confirmLabel, onCancel, onConfirm, busy }) {
  return (
    <div className="evx-confirm" role="alertdialog" aria-modal="true" aria-label={title}>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="row">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button type="button" className="red" onClick={onConfirm} disabled={busy}>
            {busy ? "Please wait…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function fmtSlot(iso) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
  return `${day} · ${time}`;
}

export const withScheme = (v) => (/^(https?:|blob:)/i.test(v || "") ? v : `https://${v}`);
export const isLink = (v) => /^(https?:\/\/)?[^\s/]+\.[^\s/]{2,}(\/\S*)?$/.test(String(v || "").trim());
export const shortUrl = (v) => String(v || "").replace(/^https?:\/\//, "").replace(/^www\./, "");
