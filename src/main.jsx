import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.jsx";
import "./index.css";
import { trackVisit } from "./lib/platformAnalytics";
import { initCtaTracking } from "./utils/analytics";
import { isChallengesPath, preloadChallenges } from "./pages/Challenges/lazy.js";

// before the first render — AuthContext strips OAuth params from the URL
trackVisit();
// GA4 cta_click for every element with a data-cta attribute
initCtaTracking();

const rootElement = document.getElementById("root");
const app = (
  <HelmetProvider>
    <App />
  </HelmetProvider>
);

// Prerendered pages (scripts/prerender.mjs) ship static HTML for AI readers and
// crawlers; React simply re-renders over it rather than hydrating, since the
// snapshot includes browser-only state (animations, auth) that would mismatch.
const start = () => createRoot(rootElement).render(app);

// Challenges pages: keep the prerendered page (or the logo) on screen until
// the page's own code is here, instead of flashing a loading screen over it.
const { pathname } = window.location;
if (isChallengesPath(pathname)) preloadChallenges(pathname).then(start);
else start();

// Pointing at or touching a link to a challenge gets it ready before the click
const warmUp = (e) => {
  const href = e.target.closest?.("a[href]")?.getAttribute("href");
  if (href && isChallengesPath(href.split(/[?#]/)[0])) preloadChallenges(href);
};
document.addEventListener("pointerover", warmUp, { passive: true });
document.addEventListener("touchstart", warmUp, { passive: true });
