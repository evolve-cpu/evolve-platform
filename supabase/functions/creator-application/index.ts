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
//                    Admin → "earn with evolve".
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

/* ── email look ──────────────────────────────────────────────────────────
   Same design as the welcome / account-deleted emails: a copy of
   emailLayout() in api/_lifecycleEmails.js (that one runs on Vercel, so it
   can't be imported here). Keep the two in step. Titles are images because
   Gmail ignores web fonts; they live in public/images/email/. */
const HEADING_FONT = "'Bricolage Grotesque','Arial Black',Helvetica,Arial,sans-serif";
const BODY_FONT = "Inter,Helvetica,Arial,sans-serif";
const HEADINGS: Record<string, [string, number, number]> = {
  "You're in!": ["youre-in.png", 117, 37],
  "New creator joined": ["creator-joined.png", 247, 36],
  "We’ve got your post": ["post-received.png", 257, 36],
  "New post to review": ["post-to-review.png", 250, 36]
};

function heading(title: string) {
  const style = `font-family:${HEADING_FONT};font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-0.03em;color:#DF0586`;
  const img = HEADINGS[title];
  if (!img) return `<h1 style="margin:0;${style}">${escapeHtml(title)}</h1>`;
  const [file, w, h] = img;
  return `<img src="${SITE}/images/email/${file}" width="${w}" height="${h}" alt="${escapeHtml(title)}" style="display:block;border:0;width:${w}px;height:${h}px;${style}">`;
}

// blocks that start with "<table" go in as they are, the rest become paragraphs
function emailLayout({ title, preheader, blocks, signOff = true }: { title: string; preheader: string; blocks: string[]; signOff?: boolean }) {
  return `<!doctype html>
<html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Inter:wght@400;500&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:#ffffff">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;padding:32px 16px">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:522px;background:#161616;border-radius:24px;overflow:hidden">
      <tr><td style="background:#FFD007;padding:40px 44px 38px;border-radius:24px 24px 0 0">
        ${heading(title)}
      </td></tr>
      <tr><td style="padding:36px 44px 32px;font-family:${BODY_FONT};color:#ffffff">
        ${blocks.map((b) => (b.startsWith("<table") ? b : `<p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#ffffff">${b}</p>`)).join("\n        ")}
        ${signOff ? `<p style="margin:36px 0 0;font-size:15px;line-height:1.55;color:#ffffff">Team evolve</p>` : ""}
      </td></tr>
      <tr><td style="padding:0 30px"><div style="height:1px;line-height:1px;font-size:0;background:#4a4a4a">&nbsp;</div></td></tr>
      <tr><td style="padding:32px 44px 40px">
        <a href="${SITE}" style="text-decoration:none"><img src="${SITE}/images/evolve-email-logo.png" width="128" height="52" alt="evolve, be remarkable" style="display:block;border:0;width:128px;height:auto"></a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

const button = (href: string, text: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 16px"><tr><td style="background:#FFD007;border-radius:12px">
          <a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 26px;font-family:${BODY_FONT};font-size:15px;font-weight:700;color:#161616;text-decoration:none">${escapeHtml(text)}</a>
        </td></tr></table>`;

// Approve and Reject side by side, "Needs changes" as a text link under them
const decisionButtons = (reviewUrl: string) => {
  const cell = (d: string, text: string, bg: string, color: string) =>
    `<td align="center" style="background:${bg};border-radius:12px">
          <a href="${escapeHtml(`${reviewUrl}&d=${d}`)}" style="display:inline-block;padding:14px 26px;font-family:${BODY_FONT};font-size:15px;font-weight:700;color:${color};text-decoration:none">${text}</a>
        </td>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr>
        ${cell("approve", "Approve", "#FFD007", "#161616")}
        <td width="12" style="width:12px;font-size:0">&nbsp;</td>
        ${cell("reject", "Reject", "#DF0586", "#ffffff")}
      </tr><tr><td colspan="3" align="center" style="padding-top:16px;font-family:${BODY_FONT};font-size:14px">
          <a href="${escapeHtml(`${reviewUrl}&d=changes`)}" style="color:#ffffff;text-decoration:underline">Needs changes</a>
        </td></tr></table>`;
};

const link = (u: string | null) =>
  u ? `<a href="${escapeHtml(u)}" style="color:#FFD007;word-break:break-all">${escapeHtml(u)}</a>` : "";

// label over value, one per line; values are already-safe HTML, empty ones are left out
const details = (rows: [string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">
    ${rows
      .filter(([, v]) => v && v !== "—")
      .map(
        ([k, v]) => `<tr><td style="padding:12px 0;border-bottom:1px solid #333333;font-family:${BODY_FONT};font-size:15px;line-height:1.5;color:#ffffff;word-break:break-word">
          <span style="display:block;margin-bottom:3px;font-size:12px;color:#9a9a9a">${escapeHtml(k)}</span>${v}
        </td></tr>`
      )
      .join("")}
  </table>`;

/* ── platform: join the program ──────────────────────────────────────── */
const HOSTS: Record<string, RegExp> = {
  Instagram: /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*instagram\.com\/[^\s\/?#][^\s]*$/i,
  LinkedIn: /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/[^\s\/?#][^\s]*$/i,
  YouTube: /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be)\/[^\s\/?#][^\s]*$/i
};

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

  const teamHtml = emailLayout({
    title: "New creator joined",
    preheader: `${name} joined Earn with evolve`,
    signOff: false,
    blocks: [
      `<b>${escapeHtml(name)}</b> just joined the creator program from the platform.`,
      details([
        ["Name", fmt(name)],
        ["Email", link(`mailto:${me.email}`).replace(">mailto:", ">")],
        ["Profile", me.username ? link(`${SITE}/profile/${encodeURIComponent(me.username)}`) : ""],
        ["Active on", fmt(profile_links)],
        ["Followers across platforms (approx.)", fmt(followers)],
        ["Posting frequency", fmt(posting_frequency)],
        ["Enjoys creating", fmt(content_types)],
        ["18+ and own work", "Confirmed"]
      ])
    ]
  });
  try {
    await sendBrevo(TEAM_EMAIL, `Creator joined — ${name}`, teamHtml, me.email);
  } catch (err) {
    console.error("team email failed:", (err as Error).message);
  }

  const first = escapeHtml(name.charAt(0).toUpperCase() + name.slice(1).split(/\s+/)[0]);
  const userHtml = emailLayout({
    title: "You're in!",
    preheader: "Welcome to the evolve creator program.",
    blocks: [
      `Hi ${first},`,
      "You’re in the <b>evolve creator program</b>. Here’s how it works:",
      "<b>1. Use evolve.</b> Try a session, a review, mentorship or a challenge.<br><b>2. Send us your post</b> from Earn with evolve, in your account settings, before you publish it. We review it within 7 days.<br><b>3. Post it</b> within 30 days of approval and tag evolve.<br><b>4. Get rewarded</b> within 7 days of approval.",
      "Honest beats polished, and it doesn’t have to be positive. Questions? Just reply to this email.",
      button(`${SITE}/app/earn`, "Send your first post")
    ]
  });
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

  const reviewUrl = `${SITE}/earn-review/${s.id}?t=${s.review_token}`;
  const teamHtml = emailLayout({
    title: "New post to review",
    preheader: `${name} · ${label}`,
    signOff: false,
    blocks: [
      `<b>${escapeHtml(name)}</b> sent a post for approval.`,
      details([
        ["Creator", `${escapeHtml(name)}${me?.email ? ` (${escapeHtml(me.email)})` : ""}`],
        ["Post", escapeHtml(label)],
        ["Caption or post text", fmt(s.caption)],
        ["Video", link(s.video_url)],
        ["Draft", link(s.draft_url)],
        ["PDF", link(s.pdf_url)],
        ["Images", (s.image_urls || []).map((u: string, i: number) => `<a href="${escapeHtml(u)}" style="color:#FFD007">Image ${i + 1}</a>`).join(" · ")]
      ]),
      ...(s.review_token
        ? [
            decisionButtons(reviewUrl),
            `<span style="font-size:13px;color:#9a9a9a">Each option opens a page to confirm and add remarks. The creator is emailed your decision.</span>`
          ]
        : ["Review it in Admin → talent pool &amp; platform."])
    ]
  });
  try {
    await sendBrevo(TEAM_EMAIL, `Post for approval — ${name} (${label})`, teamHtml, me?.email || undefined);
  } catch (err) {
    console.error("team email failed:", (err as Error).message);
  }

  if (me?.email) {
    const first = escapeHtml(name.charAt(0).toUpperCase() + name.slice(1).split(/\s+/)[0]);
    const userHtml = emailLayout({
      title: "We’ve got your post",
      preheader: "We’ll review it within 7 days.",
      blocks: [
        `Hi ${first},`,
        `We’ve got your post for approval: <b>${escapeHtml(label)}</b>.`,
        "We’ll review it within 7 days and email you either way. Please hold off on posting until it’s approved. After that, you have 30 days to post it and tag evolve.",
        button(`${SITE}/app/earn`, "Check its status")
      ]
    });
    try {
      await sendBrevo(me.email, "We've got your post for approval", userHtml, TEAM_EMAIL);
    } catch (err) {
      console.error("confirmation email failed:", (err as Error).message);
    }
  }
  return json({ ok: true });
}
//post added