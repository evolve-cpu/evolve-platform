// "Earn with evolve" creator program application handler.
//
// Called by /earn-with-evolve/apply (src/pages/CreatorApplication.jsx).
//   1. validates the submission
//   2. stores it in public.creator_applications (service role)
//   3. emails the evolve team (content@evolvedesign.academy) with every answer
//   4. emails the applicant a "we got your application" confirmation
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
