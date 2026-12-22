import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { initial } from "./lib";

const svg = (d, sw = 2) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

export const I = {
  back: svg(<path d="M15 6l-6 6 6 6" />, 2.4),
  chev: svg(<path d="M9 6l6 6-6 6" />, 2.2),
  down: svg(<path d="M6 9l6 6 6-6" />, 2.2),
  x: svg(<path d="M6 6l12 12M18 6L6 18" />, 2.4),
  check: svg(<path d="M5 13l4 4L19 7" />, 2.8),
  search: svg(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>),
  filter: svg(<path d="M4 6h16M7 12h10M10 18h4" />),
  info: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></>),
  shield: svg(<><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>),
  clock: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  spark: svg(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />),
  cal: svg(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  video: svg(<><rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3" /></>),
  people: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6" /></>),
  ext: svg(<><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" /></>),
  file: svg(<><path d="M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8z" /><path d="M14 3v5h5" /></>),
  home: svg(<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" />),
  events: svg(<><path d="M3 8.5a2.5 2.5 0 000 5V17a2 2 0 002 2h14a2 2 0 002-2v-3.5a2.5 2.5 0 000-5V7a2 2 0 00-2-2H5a2 2 0 00-2 2v1.5z" /><path d="M13 6v2M13 11v2M13 16v2" /></>),
  community: svg(<><circle cx="8" cy="9" r="3.2" /><circle cx="16.2" cy="9.6" r="2.6" /><path d="M2.5 20c.4-3.6 3-5.6 5.8-5.6 1.5 0 2.8.5 3.8 1.4M12.4 15.1c.9-.7 2-1.1 3.2-1.1 2.6 0 4.7 1.8 5.1 4.9" /></>),
  network: svg(<><circle cx="6" cy="6.5" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="12" cy="18" r="2.5" /><path d="M8.3 7.2l7.4.5M7.3 8.7l3.6 7M16.8 10.3l-3.6 5.8" /></>),
  heart: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-7-4.5-9-9a5 5 0 019-3 5 5 0 019 3c-2 4.5-9 9-9 9z" />
    </svg>
  ),
  google: (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 019.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 000 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  ),
  mail: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>),
  discord: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.3 5.4A16 16 0 0015.4 4l-.5 1a15 15 0 00-4.8 0l-.5-1a16 16 0 00-3.9 1.4C3.2 9.1 2.5 12.7 2.8 16.3a16 16 0 004.9 2.5l1-1.6c-.6-.2-1.1-.5-1.6-.9l.4-.3a11.5 11.5 0 009.8 0l.4.3c-.5.4-1.1.7-1.6.9l1 1.6a16 16 0 004.9-2.5c.4-4.2-.7-7.8-2.8-10.9zM9.4 14.1c-.9 0-1.7-.8-1.7-1.9s.7-1.9 1.7-1.9 1.7.8 1.7 1.9-.7 1.9-1.7 1.9zm5.2 0c-.9 0-1.7-.8-1.7-1.9s.7-1.9 1.7-1.9 1.7.8 1.7 1.9-.7 1.9-1.7 1.9z" />
    </svg>
  )
};

/** picture or first letter */
export function Pic({ src, text }) {
  return src ? <img src={src} alt="" /> : <>{initial(text)}</>;
}

/** bottom sheet on phones, centred dialog on desktop */
export function Sheet({ open, onClose, labelledBy, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="gate" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {onClose && (
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            {I.x}
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }) {
  const [msg, setMsg] = useState("");
  const t = useRef();
  const show = useCallback((m) => {
    clearTimeout(t.current);
    setMsg(m);
    t.current = setTimeout(() => setMsg(""), 2200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="cx-toast" role="status">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

export const Spinner = () => <span className="spin" aria-label="Loading" />;
