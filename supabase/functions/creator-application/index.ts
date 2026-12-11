// "Earn with evolve" creator program handler.
//
// body.kind:
//   "platform_join"  the two-step join form on /app/earn (EarnView.jsx).
//                    Signed-in only. Stores it in creator_applications
//                    (source 'platform'), stamps profiles.earn_joined_at,
//                    emails content@ every answer and welcomes the person.
//   "submission"     a post sent in for approval (earn_submissions row,
//                    inserted by the browser). Emails content@ the details
//                    and confirms to the person. Approval happens in
//                    Admin → "talent pool & platform".
//   (none)           the old website form (/earn-with-evolve/apply) —
//                    that page now redirects to /app/earn; kept so an
//                    old open tab still submits.
//
// Runs as a Supabase Edge Function (not a Vercel one) to stay under Vercel's
// per-project serverless function cap.
//
// Deploy:  supabase functions deploy creator-application
// Secrets: BREVO_API_KEY (already set for send-review-email)
//          CREATOR_APPLICATIONS_TEAM_EMAIL — optional, defaults to content@evolvedesign.academy
// Table:   supabase/migrations/creator_applications.sql

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY") ?? "";
const TEAM_EMAIL =
  Deno.env.get("CREATOR_APPLICATIONS_TEAM_EMAIL") ?? "content@evolvedesign.academy";
const SENDER = { name: "evolve", email: "noreply@evolvedesign.academy" };
const SITE = Deno.env.get("SITE_URL") ?? "https://www.evolvedesign.academy";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (v: unknown, max = 500) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

const list = (v: unknown) =>
  Array.isArray(v)
    ? v
        .filter((x) => typeof x === "string")
        .map((x) => (x as string).trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 20)
    : [];

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const fmt = (v: string | string[] | number | null) => {
  if (Array.isArray(v)) return v.length ? v.map(escapeHtml).join(", ") : "—";
  if (v === null || v === "") return "—";
  return escapeHtml(String(v)).replace(/\n/g, "<br />");
};

async function sendBrevo(to: string, subject: string, html: string, replyTo?: string) {
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: SENDER,
      to: [{ email: to }],
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      subject,
      htmlContent: html
    })
  });
  if (!r.ok) throw new Error(`Brevo error: ${await r.text()}`);
}

// Resolve the signed-in user from their access token, if any — never trust a
// user_id sent in the body. The anon key isn't a user token, so this is null
// for signed-out visitors.
async function resolveUserId(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    const { data } = await supabase.auth.getUser(token);
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid body" }, 400);
  }

  if (body.kind === "platform_join") return platformJoin(req, body);
  if (body.kind === "submission") return submissionNotify(req, body);

  // honeypot — real users never see or fill this field
  if (str(body.website)) return json({ ok: true });

  const app = {
    email: str(body.email, 254),
    name: str(body.name, 120),
    age: Number.parseInt(String(body.age ?? ""), 10),
    location: str(body.location, 200),
    describes_you: str(body.describes_you, 200),
    platforms: list(body.platforms),
    profile_links: str(body.profile_links, 2000),
    followers: str(body.followers, 50),
    posting_frequency: str(body.posting_frequency, 50),
    primary_followers: list(body.primary_followers),
    recent_post_links: str(body.recent_post_links, 2000) || null,
    used_on_evolve: list(body.used_on_evolve),
    content_types: list(body.content_types),
    content_themes: list(body.content_themes)
  };

  const missing =
    !EMAIL_RE.test(app.email) ||
    app.name.length < 2 ||
    !Number.isFinite(app.age) ||
    app.age < 13 ||
    app.age > 100 ||
    !app.location ||
    !app.describes_you ||
    !app.platforms.length ||
    !app.profile_links ||
    !app.followers ||
    !app.posting_frequency ||
    !app.primary_followers.length ||
    !app.used_on_evolve.length ||
    !app.content_types.length ||
    !app.content_themes.length;
  if (missing) return json({ error: "missing or invalid fields" }, 400);

  const user_id = await resolveUserId(req);

  // 1) store — if this fails we still email the team so nothing is lost
  let stored = true;
  const { error: dbError } = await supabase
    .from("creator_applications")
    .insert({ ...app, user_id });
  if (dbError) {
    stored = false;
    console.error("creator_applications insert failed:", dbError.message);
  }

  // 2) team notification
  const rows: [string, string | string[] | number | null][] = [
    ["Email", app.email],
    ["Name", app.name],
    ["Age", app.age],
    ["Based in", app.location],
    ["Describes them best", app.describes_you],
    ["Active on", app.platforms],
    ["Public profile links", app.profile_links],
    ["Followers (approx.)", app.followers],
    ["Posting frequency", app.posting_frequency],
    ["Primary followers", app.primary_followers],
    ["Recent post links", app.recent_post_links],
    ["Used on evolve", app.used_on_evolve],
    ["Enjoys creating", app.content_types],
    ["Interested themes", app.content_themes]
  ];
  const teamHtml = `
    <div style="font-family:Arial,sans-serif;color:#111;max-width:640px">
      <h2 style="margin:0 0 4px">New creator program application</h2>
      <p style="margin:0 0 16px;color:#555">Earn with evolve · ${new Date().toUTCString()}</p>
      ${stored ? "" : `<p style="color:#b91c1c"><strong>Note:</strong> this application could not be saved to the database — this email is the only copy.</p>`}
      <table cellpadding="8" style="border-collapse:collapse;width:100%">
        ${rows
          .map(
            ([k, v]) => `<tr style="border-bottom:1px solid #eee">
              <td style="vertical-align:top;width:190px;color:#555"><strong>${k}</strong></td>
              <td style="vertical-align:top">${fmt(v)}</td>
            </tr>`
          )
          .join("")}
      </table>
    </div>`;

  try {
    await sendBrevo(
      TEAM_EMAIL,
      `New creator application — ${app.name}`,
      teamHtml,
      app.email
    );
  } catch (err) {
    console.error("team email failed:", (err as Error).message);
    // the team email is the safety net when the DB write fails — if both fail,
    // tell the applicant to retry rather than silently dropping them
    if (!stored) return json({ error: "could not submit, please try again" }, 500);
  }

  // 3) applicant confirmation — best-effort
  const firstName = escapeHtml(app.name.split(/\s+/)[0]);
  const userHtml = `
    <div style="font-family:Arial,sans-serif;color:#111;max-width:560px;line-height:1.55">
      <p>Hi ${firstName},</p>
      <p>Thanks for applying to the <strong>evolve creator program</strong> — your application has been submitted.</p>
      <p>We're inviting creators in batches. Our team will go through your application and get back to you on this email.</p>
      <p>In the meantime, keep using evolve — the realer your experience, the better your story.</p>
      <p style="margin-top:24px">— team evolve</p>
    </div>`;
  try {
    await sendBrevo(app.email, "Your evolve creator program application is in", userHtml);
  } catch (err) {
    console.error("applicant email failed:", (err as Error).message);
  }

  return json({ ok: true });
});

/* ── platform: join the program ──────────────────────────────────────── */
const HOSTS: Record<string, RegExp> = {
  Instagram: /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*instagram\.com\/[^\s\/?#][^\s]*$/i,
  LinkedIn: /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/[^\s\/?#][^\s]*$/i,
  YouTube: /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be)\/[^\s\/?#][^\s]*$/i
};

const table = (rows: [string, string | string[] | number | null][]) => `
  <table cellpadding="8" style="border-collapse:collapse;width:100%">
    ${rows
      .map(
        ([k, v]) => `<tr style="border-bottom:1px solid #eee">
          <td style="vertical-align:top;width:190px;color:#555"><strong>${k}</strong></td>
          <td style="vertical-align:top">${fmt(v)}</td>
        </tr>`
      )
      .join("")}
  </table>`;

async function profileOf(id: string) {
  const { data } = await supabase.from("profiles").select("name, email, username").eq("id", id).maybeSingle();
  return data as { name: string | null; email: string | null; username: string | null } | null;
}

async function platformJoin(req: Request, body: Record<string, unknown>) {
  const user_id = await resolveUserId(req);
  if (!user_id) return json({ error: "sign in first" }, 401);
  const me = await profileOf(user_id);
  if (!me?.email) return json({ error: "no email on this account" }, 400);

  const rawLinks = (body.links && typeof body.links === "object" ? body.links : {}) as Record<string, unknown>;
  const links: Record<string, string> = {};
  for (const k of Object.keys(HOSTS)) {
    const v = str(rawLinks[k], 300);
    if (v) links[k] = v;
  }
  const followers = str(body.followers, 50);
  const posting_frequency = str(body.posting_frequency, 50);
  const content_types = list(body.content_types);
  const bad =
    !Object.keys(links).length ||
    Object.entries(links).some(([k, v]) => !HOSTS[k].test(v)) ||
    !followers ||
    !posting_frequency ||
    !content_types.length ||
    body.adult !== true;
  if (bad) return json({ error: "missing or invalid fields" }, 400);

  const name = me.name || me.email.split("@")[0];
  const platforms = Object.keys(links);
  const profile_links = platforms.map((k) => `${k}: ${links[k]}`).join("\n");

  const { error: dbError } = await supabase.from("creator_applications").insert({
    user_id,
    email: me.email,
    name,
    platforms,
    profile_links,
    followers,
    posting_frequency,
    content_types,
    source: "platform",
    adult_confirmed: true
  });
  if (dbError) console.error("creator_applications insert failed:", dbError.message);

  const joinedAt = new Date().toISOString();
  const { error: pErr } = await supabase.from("profiles").update({ earn_joined_at: joinedAt }).eq("id", user_id);
  if (pErr) console.error("earn_joined_at update failed:", pErr.message);
  if (dbError && pErr) return json({ error: "could not join, please try again" }, 500);

  const teamHtml = `
    <div style="font-family:Arial,sans-serif;color:#111;max-width:640px">
      <h2 style="margin:0 0 4px">New creator joined the program</h2>
      <p style="margin:0 0 16px;color:#555">Earn with evolve · from the platform · ${new Date().toUTCString()}</p>
      ${table([
        ["Name", name],
        ["Email", me.email],
        ["Profile", me.username ? `https://evolvedesign.academy/profile/${me.username}` : null],
        ["Active on", profile_links],
        ["Followers (approx.)", followers],
        ["Posting frequency", posting_frequency],
        ["Enjoys creating", content_types],
        ["18+ and own work", "Confirmed"]
      ])}
    </div>`;
  try {
    await sendBrevo(TEAM_EMAIL, `Creator joined — ${name}`, teamHtml, me.email);
  } catch (err) {
    console.error("team email failed:", (err as Error).message);
  }

  const first = escapeHtml(name.split(/\s+/)[0]);
  const userHtml = `
    <div style="font-family:Arial,sans-serif;color:#111;max-width:560px;line-height:1.55">
      <p>Hi ${first},</p>
      <p>You're in the <strong>evolve creator program</strong>.</p>
      <p>Here's how it works: use evolve (a session, a review, mentorship or a challenge), then send us your post from the <strong>Earn</strong> tab on the platform before you publish it. We review every post within 7 days. Once it's approved, post it within 30 days and tag evolve, and your reward lands within 7 days.</p>
      <p>Honest beats polished, and it doesn't have to be positive. Questions? Just reply to this email.</p>
      <p style="margin-top:24px">— team evolve</p>
    </div>`;
  try {
    await sendBrevo(me.email, "You're in the evolve creator program", userHtml, TEAM_EMAIL);
  } catch (err) {
    console.error("welcome email failed:", (err as Error).message);
  }

  return json({ ok: true, earn_joined_at: joinedAt });
}

/* ── platform: a post sent in for approval ─────────────────────────────── */
async function submissionNotify(req: Request, body: Record<string, unknown>) {
  const user_id = await resolveUserId(req);
  if (!user_id) return json({ error: "sign in first" }, 401);
  const id = str(body.submission_id, 64);
  const { data: s } = await supabase.from("earn_submissions").select("*").eq("id", id).eq("user_id", user_id).maybeSingle();
  if (!s) return json({ error: "submission not found" }, 404);
  const me = await profileOf(user_id);
  const name = me?.name || me?.email?.split("@")[0] || "A creator";
  const label = `${str(body.platform_label, 60) || s.platform} · ${str(body.format_label, 80) || s.format}`;

  const links = (u: string | null) => (u ? `<a href="${escapeHtml(u)}">${escapeHtml(u)}</a>` : "—");
  const teamHtml = `
    <div style="font-family:Arial,sans-serif;color:#111;max-width:640px">
      <h2 style="margin:0 0 4px">New post sent for approval</h2>
      <p style="margin:0 0 16px;color:#555">Earn with evolve · decide here, or in Admin → talent pool &amp; platform</p>
      ${s.review_token ? `<p style="margin:0 0 20px">
        <a href="${SITE}/earn-review/${s.id}?t=${s.review_token}&amp;d=approve" style="display:inline-block;padding:12px 22px;margin:0 8px 8px 0;border-radius:10px;background:#16a34a;color:#fff;font-weight:bold;text-decoration:none">Approve</a>
        <a href="${SITE}/earn-review/${s.id}?t=${s.review_token}&amp;d=changes" style="display:inline-block;padding:12px 22px;margin:0 8px 8px 0;border-radius:10px;background:#dc2626;color:#fff;font-weight:bold;text-decoration:none">Needs changes</a>
        <br /><span style="font-size:12px;color:#777">Each button opens a page to confirm (and add remarks). The creator is emailed your decision.</span>
      </p>` : ""}
      <table cellpadding="8" style="border-collapse:collapse;width:100%">
        <tr style="border-bottom:1px solid #eee"><td style="width:190px;color:#555"><strong>Creator</strong></td><td>${escapeHtml(name)} (${escapeHtml(me?.email || "")})</td></tr>
        <tr style="border-bottom:1px solid #eee"><td style="color:#555"><strong>Post</strong></td><td>${escapeHtml(label)}</td></tr>
        <tr style="border-bottom:1px solid #eee"><td style="color:#555"><strong>Caption</strong></td><td>${fmt(s.caption)}</td></tr>
        <tr style="border-bottom:1px solid #eee"><td style="color:#555"><strong>Video</strong></td><td>${links(s.video_url)}</td></tr>
        <tr style="border-bottom:1px solid #eee"><td style="color:#555"><strong>Draft</strong></td><td>${links(s.draft_url)}</td></tr>
        <tr style="border-bottom:1px solid #eee"><td style="color:#555"><strong>PDF</strong></td><td>${links(s.pdf_url)}</td></tr>
        <tr><td style="vertical-align:top;color:#555"><strong>Images</strong></td><td>${(s.image_urls || []).map((u: string) => links(u)).join("<br />") || "—"}</td></tr>
      </table>
    </div>`;
  try {
    await sendBrevo(TEAM_EMAIL, `Post for approval — ${name} (${label})`, teamHtml, me?.email || undefined);
  } catch (err) {
    console.error("team email failed:", (err as Error).message);
  }

  if (me?.email) {
    const first = escapeHtml(name.split(/\s+/)[0]);
    const userHtml = `
      <div style="font-family:Arial,sans-serif;color:#111;max-width:560px;line-height:1.55">
        <p>Hi ${first},</p>
        <p>We've got your post for approval (<strong>${escapeHtml(label)}</strong>).</p>
        <p>We'll review it within 7 days and let you know. You can check on it any time under <strong>Earn → Status</strong> on the platform. Once it's approved, post it within 30 days and tag evolve.</p>
        <p style="margin-top:24px">— team evolve</p>
      </div>`;
    try {
      await sendBrevo(me.email, "We've got your post for approval", userHtml, TEAM_EMAIL);
    } catch (err) {
      console.error("confirmation email failed:", (err as Error).message);
    }
  }
  return json({ ok: true });
}
