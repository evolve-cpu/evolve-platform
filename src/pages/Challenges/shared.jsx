import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";

export const RAYS = "/challenges/rays.svg";

// Typetober's card is an alphabet instead of a picture
const TILES = [
  ["#FFD007", "#DF0586"], ["#C2FD5C", "#DF0586"], ["#01F1D9", "#161616"], ["#DF0586", "#FFD007"],
  ["#161616", "#C2FD5C"], ["#FFE470", "#7A45BB"], ["#A35BFB", "#161616"], ["#EB5328", "#161616"]
];
export const LETTER_TILES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ&!".split("").map((letter, i) => {
  // seven to a row; shift every row so the same colour never sits on top of itself
  const [background, color] = TILES[(i + Math.floor(i / 7) * 3) % TILES.length];
  return { letter, background, color };
});

export function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M1 7H13M7 1L13 7L7 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Where a link typed in the admin really goes: the Typetober gallery opens
 *  straight on the platform for someone who is already signed in. */
export function useChallengeLink() {
  const { user } = useAuth();
  return (to) => (user && to === "/typetober" ? "/app/typetober" : to);
}

/** Same-site paths stay in the app; full URLs open in a new tab. */
export function SmartLink({ to, children, ...rest }) {
  const resolve = useChallengeLink();
  const url = resolve(String(to || "").trim());
  if (url.startsWith("/") && !url.startsWith("//")) {
    return (
      <Link to={url} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={/^https?:\/\//i.test(url) ? url : `https://${url}`} target="_blank" rel="noopener noreferrer" {...rest}>
      {children}
    </a>
  );
}

/** Top left of the Typetober recap, which has no site header. */
export function BackLink({ to }) {
  return (
    <Link to={to} className="ch-back" data-cta="web_challenge_back">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M11 3L5 9l6 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      All challenges
    </Link>
  );
}

/** Yellow rays hero, about two thirds of a screen tall, shared by the list and every challenge page. */
export function RaysHero({ children }) {
  return (
    <section className="ch-hero">
      <img src={RAYS} alt="" aria-hidden="true" className="ch-rays" />
      <div className="ch-wrap ch-hero-in">{children}</div>
    </section>
  );
}
