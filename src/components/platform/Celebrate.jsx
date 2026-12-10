import { useEffect, useState } from "react";
import { Icon } from "./ui";

/* "You're in the talent pool": shown once per browser when an admin
   approves someone. Closing it makes the Network tab "arrive" in the nav
   and, with "Take me there", opens it. Shared by both layouts. */
export function useCelebration(approved, userId, goNetwork) {
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  const [arrive, setArrive] = useState(false);

  useEffect(() => {
    if (!approved || !userId) return;
    const key = `evolve_pool_celebrated_${userId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      return;
    }
    setOpen(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setShow(true)));
  }, [approved, userId]);

  function close(goThere) {
    setShow(false);
    setTimeout(() => {
      setOpen(false);
      setArrive(true);
      setTimeout(() => setArrive(false), 1400);
      if (goThere) setTimeout(goNetwork, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 100 : 900);
    }, 250);
  }

  return { open, show, arrive, close };
}

export function CelebrateSheet({ cel }) {
  if (!cel.open) return null;
  return (
    <div className={`evx-cel${cel.show ? " show" : ""}`} role="dialog" aria-modal="true" aria-labelledby="evx-cel-title" onClick={(e) => e.target === e.currentTarget && cel.close(false)}>
      <Confetti />
      <div className="evx-cel-sheet">
        <span className="grab" aria-hidden="true" />
        <span className="evx-badge">
          <Icon.check style={{ strokeWidth: 2.8 }} />
        </span>
        <h2 id="evx-cel-title">You’re in the talent pool</h2>
        <p>Your profile is now listed, and hiring teams can find you.</p>
        <p className="new">
          New for you: <b>Network</b>, where you can see your profile and other designers.
        </p>
        <button type="button" className="evx-btn wide" autoFocus onClick={() => cel.close(true)}>
          Take me there
        </button>
        <button type="button" className="evx-ghost" onClick={() => cel.close(false)}>
          Not now
        </button>
      </div>
    </div>
  );
}

const COLORS = ["#FFD007", "#DF0586", "#A35BFB", "#C2FD5C", "#fff"];
function Confetti() {
  const [bits] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? []
      : Array.from({ length: 70 }, (_, n) => ({
          left: Math.random() * 100,
          dx: (Math.random() - 0.5) * 160,
          r: Math.random() * 720 - 360,
          delay: Math.random() * 0.5,
          dur: 2.2 + Math.random() * 1.4,
          round: n % 3 === 0,
          color: COLORS[n % COLORS.length]
        }))
  );
  return (
    <div className="evx-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i
          key={i}
          style={{
            left: `${b.left}%`,
            background: b.color,
            "--dx": `${b.dx}px`,
            "--r": `${b.r}deg`,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.dur}s`,
            borderRadius: b.round ? "50%" : undefined
          }}
        />
      ))}
    </div>
  );
}
