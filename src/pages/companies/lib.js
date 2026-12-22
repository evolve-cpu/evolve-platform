// evolve for companies: shared helpers and data calls.
// Tables, functions and rules: supabase/migrations/corporate_app.sql
import { supabase } from "../../supabaseClient";

// kept in step with public.is_free_email_domain() in corporate_app.sql
export const FREE_DOMAINS = [
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com",
  "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "live.com", "msn.com",
  "rediffmail.com", "zoho.com", "zohomail.in", "gmx.com", "yandex.com", "mail.com"
];

export const TEAM_SIZES = ["1–10", "11–50", "51–200", "201–1,000", "1,000+"];
export const INTRO_KINDS = ["Internship", "Freelance", "Full-time", "Just a chat"];
export const COLORS = ["#FFD007", "#DF0586", "#A35BFB", "#C2FD5C"];
export const DISCORD_URL = "https://discord.gg/MmfaqCPdF7";

export const emailOk = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || "").trim());
export const isFreeEmail = (v) => FREE_DOMAINS.includes(String(v || "").split("@")[1]?.toLowerCase() || "");
export const webOk = (v) => /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(String(v || "").trim());
export const bareDomain = (v) =>
  String(v || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "");
export const withScheme = (v) => (/^https?:\/\//i.test(v || "") ? v : `https://${v}`);
export const initial = (t) => (String(t || "?").trim()[0] || "?").toUpperCase();
export const firstName = (t) => String(t || "").trim().split(/\s+/)[0] || "";
export const colorFor = (key) => {
  const s = String(key || "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
};

// "ria.kapoor@acme.com" → "Ria Kapoor" (a starting guess the person can fix)
export const nameFromEmail = (e) =>
  String(e || "")
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

// "acmestudio.com" → "Acmestudio"
export const companyFromEmail = (e) => {
  const d = String(e || "").split("@")[1]?.split(".")[0] || "";
  return d ? d[0].toUpperCase() + d.slice(1) : "";
};

export const fmtDay = (iso) =>
  new Date(iso).toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", weekday: "short", month: "short", day: "numeric" });
export const fmtTime = (iso) =>
  new Date(iso).toLocaleTimeString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).toLowerCase();
export const fmtWhen = (iso) => `${fmtDay(iso)} · ${fmtTime(iso)}`;

// what a designer "is", for the list row and profile card
export function designerRole(d) {
  if (d.designation) return d.designation;
  if (d.design_area) return `${d.design_area} designer`;
  return d.career_stage === "student" ? "Design student" : "Designer";
}
export function designerWhere(d) {
  if (d.location) return d.location;
  if (d.career_stage === "working" && d.company) return d.company;
  if (d.career_stage === "student" && d.school_name) return d.school_name;
  return "";
}

/* ───────────────────────── data ───────────────────────── */

const raise = (error) => {
  if (error) throw new Error(error.message || "Something went wrong");
};

export async function loadCompany(userId) {
  const { data: member, error } = await supabase
    .from("company_members")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  raise(error);
  if (!member) return { member: null, company: null };
  const { data: company, error: e2 } = await supabase
    .from("companies")
    .select("*")
    .eq("id", member.company_id)
    .maybeSingle();
  raise(e2);
  return { member, company };
}

export async function createCompany({ name, website, teamSize, fullName, jobTitle }) {
  const { data, error } = await supabase.rpc("create_company", {
    p_name: name,
    p_website: website,
    p_team_size: teamSize,
    p_full_name: fullName,
    p_job_title: jobTitle
  });
  raise(error);
  return data;
}

export async function updateCompany(id, patch) {
  const { data, error } = await supabase.from("companies").update(patch).eq("id", id).select().single();
  raise(error);
  return data;
}

export async function updateMember(companyId, userId, patch) {
  const { data, error } = await supabase
    .from("company_members")
    .update(patch)
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .select()
    .single();
  raise(error);
  return data;
}

// logo / photo → company-assets/<user id>/<kind>-<time>.<ext>
export async function uploadImage(userId, kind, file) {
  if (!file.type.startsWith("image/")) throw new Error("Pick an image file");
  if (file.size > 5 * 1024 * 1024) throw new Error("Pick an image under 5 MB");
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  const path = `${userId}/${kind}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("company-assets").upload(path, file, { upsert: true, contentType: file.type });
  raise(error);
  return supabase.storage.from("company-assets").getPublicUrl(path).data.publicUrl;
}

export async function draftAbout() {
  const { data, error } = await supabase.functions.invoke("company-about", { body: {} });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return String(data?.about || "");
}

export async function listRows(table, companyId) {
  const { data, error } = await supabase.from(table).select("*").eq("company_id", companyId).order("created_at");
  raise(error);
  return data || [];
}
export async function saveRow(table, row) {
  const q = row.id
    ? supabase.from(table).update(row).eq("id", row.id)
    : supabase.from(table).insert(row);
  const { data, error } = await q.select().single();
  raise(error);
  return data;
}
export async function deleteRow(table, id) {
  const { error } = await supabase.from(table).delete().eq("id", id);
  raise(error);
}

export async function loadTalent() {
  const { data, error } = await supabase.rpc("company_talent_pool");
  raise(error);
  return data || [];
}

export async function loadShortlist(companyId) {
  const { data, error } = await supabase.from("company_shortlist").select("designer_id").eq("company_id", companyId);
  raise(error);
  return (data || []).map((r) => r.designer_id);
}
export async function setShortlisted(companyId, userId, designerId, on) {
  const { error } = on
    ? await supabase.from("company_shortlist").insert({ company_id: companyId, designer_id: designerId, added_by: userId })
    : await supabase.from("company_shortlist").delete().eq("company_id", companyId).eq("designer_id", designerId);
  if (error && error.code !== "23505") raise(error);
}

export async function loadIntros(companyId) {
  const { data, error } = await supabase
    .from("company_intro_requests")
    .select("id, designer_id, kind, status, created_at")
    .eq("company_id", companyId);
  raise(error);
  return data || [];
}
export async function sendIntro({ companyId, userId, designerId, kind, message }) {
  const { data, error } = await supabase
    .from("company_intro_requests")
    .insert({ company_id: companyId, requested_by: userId, designer_id: designerId, kind, message })
    .select("id, designer_id, kind, status, created_at")
    .single();
  if (error?.code === "23505") throw new Error("You’ve already asked for an intro to this designer");
  raise(error);
  return data;
}

export async function openSlots() {
  const { data, error } = await supabase
    .from("verification_slots")
    .select("id, starts_at")
    .eq("is_booked", false)
    .gt("starts_at", new Date(Date.now() + 2 * 3600e3).toISOString())
    .order("starts_at")
    .limit(12);
  raise(error);
  return data || [];
}
export async function bookCall(slotId) {
  const { data, error } = await supabase.rpc("company_book_call", { p_slot: slotId });
  raise(error);
  return data;
}
export async function callTime() {
  const { data } = await supabase.rpc("company_call_time");
  return data || null;
}

export async function loadEvents(userId) {
  const [{ data: events, error }, { data: regs }] = await Promise.all([
    supabase.from("events").select("*").eq("status", "published").order("start_time", { ascending: true }),
    supabase.from("event_registrations").select("event_id, status").eq("user_id", userId)
  ]);
  raise(error);
  const ids = (events || []).map((e) => e.id);
  let going = {};
  if (ids.length) {
    const { data: counts } = await supabase.rpc("event_going_counts", { event_ids: ids });
    (counts || []).forEach((c) => (going[c.event_id] = Number(c.going ?? c.count ?? 0)));
  }
  const mine = {};
  (regs || []).forEach((r) => (mine[r.event_id] = r.status));
  return { events: events || [], mine, going };
}

// reserve / release a spot. A released spot keeps its row (unique per
// person), so reserving again flips it back.
export async function setReserved(userId, eventId, on, existing) {
  if (on && !existing) {
    const { data, error } = await supabase
      .from("event_registrations")
      .insert({ event_id: eventId, user_id: userId, answers: {} })
      .select("status")
      .single();
    raise(error);
    return data.status;
  }
  const { data, error } = await supabase
    .from("event_registrations")
    .update({ status: on ? "registered" : "cancelled" })
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .select("status")
    .single();
  raise(error);
  return data.status;
}

export async function deleteCompanyAccount(callAdminApi) {
  const { error } = await supabase.rpc("company_delete_self");
  raise(error);
  const res = await callAdminApi({ op: "delete_account" });
  if (res?.error) throw new Error(res.error.message);
}
