import { supabase } from "../supabaseClient";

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

const LIST_COLUMNS = "id, slug, title, blurb, cover_url, starts_on, status";

export async function fetchChallenges() {
  const { data, error } = await supabase
    .from("challenges")
    .select(LIST_COLUMNS)
    .neq("status", "draft")
    .order("starts_on", { ascending: true });
  if (error) throw error;
  const rows = data || [];
  return {
    upcoming: rows.filter((c) => c.status !== "past"),
    past: rows.filter((c) => c.status === "past").reverse()
  };
}

export async function fetchChallenge(slug) {
  const { data, error } = await supabase
    .from("challenges")
    .select(`${LIST_COLUMNS}, content`)
    .eq("slug", slug)
    .neq("status", "draft")
    .maybeSingle();
  if (error) throw error;
  return data ? { ...data, content: data.content || {} } : null;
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
