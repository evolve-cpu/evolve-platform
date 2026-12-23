import { loadChallenges } from "../../lib/challenges";
import preloadable from "../../lib/preloadable";

export const Challenges = preloadable(() => import("./Challenges.jsx"));
export const ChallengeDetail = preloadable(() => import("./ChallengeDetail.jsx"));

export const isChallengesPath = (path) => /^\/challenges(\/|$)/.test(path);

/** Gets the code and content for a challenges page ready; never rejects. */
export function preloadChallenges(path) {
  loadChallenges().catch(() => {}); // the page itself reports a failure
  const page = /^\/challenges\/[^/]/.test(path) ? ChallengeDetail : Challenges;
  return page.preload().catch(() => {});
}
