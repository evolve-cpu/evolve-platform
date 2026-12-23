import { useEffect, useState } from "react";

/*
  evolve challenges: rows of public.challenges (supabase/migrations/
  challenges.sql), written from Admin → "challenges".

  Columns: slug, title, blurb, cover_url, starts_on, status
  (draft | coming_soon | live | past) and `content`, which holds the page:

    page (live)  hero_title, hero_subtitle, date_label, about,
                 example_prompt, examples[{image_url, alt, colors, text,
                 credit, credit_url}], timeline[{date, title, text}],
                 steps[{title, text}], tip, ticker, faqs[{q, a}],
                 closing_title, closing_text, button_label, button_url
    recap (past) hero_title, date_label, recap_about, sponsors,
                 winners_text, winners[{name, note, image_1..3, link}],
                 awards[{award, winner}], gallery_url, gallery_text

  Anything left empty is simply not shown.
*/

/*
  Speed: all the public rows together are only a few KB, so one request
  brings every challenge with its content. index.html starts that request
  before the app's code has even downloaded (window.__challenges); the copy
  kept in the browser lets repeat visits show straight away and then update.
  A plain fetch, because supabase-js holds every query until the visitor's
  sign-in has been checked, and these rows are public anyway.
*/
const API = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/challenges?select=id,slug,title,blurb,cover_url,starts_on,status,content&status=neq.draft&order=starts_on.asc`;
const STORE = "evolve_challenges_v1";
const FRESH_MS = 60_000;

let rows = null;
let loadedAt = 0;
let pending = null;

try {
  const saved = JSON.parse(localStorage.getItem(STORE));
  if (Array.isArray(saved)) rows = saved;
} catch {
  // private mode or a damaged copy: load normally
}

async function request() {
  const early = window.__challenges;
  window.__challenges = null;
  let data = early ? await early : null; // null when the early request failed
  if (!Array.isArray(data)) {
    const res = await fetch(API, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  }
  rows = data;
  loadedAt = Date.now();
  try {
    localStorage.setItem(STORE, JSON.stringify(data));
  } catch {
    // storage full or blocked: only the instant repeat visit is lost
  }
  return data;
}

/** The latest rows; asks the server at most once a minute. */
export function loadChallenges() {
  if (rows && Date.now() - loadedAt < FRESH_MS) return Promise.resolve(rows);
  pending ??= request().finally(() => {
    pending = null;
  });
  return pending;
}

/** The saved copy at once if there is one, then the latest.
    checked: the server has answered (or failed), so a missing row is really missing. */
export function useChallenges() {
  const [state, setState] = useState(() => ({ rows, checked: Date.now() - loadedAt < FRESH_MS, failed: false }));
  useEffect(() => {
    let alive = true;
    loadChallenges()
      .then((latest) => alive && setState({ rows: latest, checked: true, failed: false }))
      .catch((err) => {
        console.error("challenges load error:", err.message);
        if (alive) setState((s) => ({ ...s, checked: true, failed: true }));
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

const MONTHS = ["Jan", "Feb", "March", "April", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"];

/** "2027-02-01" → { month: "Feb", year: "2027" } (no time zone involved) */
export function monthAndYear(day) {
  const [year, month] = String(day || "").split("-");
  return { month: MONTHS[Number(month) - 1] || "", year: year || "" };
}

/** "#F2A516, #7FB2F0" → ["#F2A516", "#7FB2F0"], dropping anything that isn't a hex colour */
export const parseColors = (text) => String(text || "").match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || [];

export const paragraphs = (text) =>
  String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
