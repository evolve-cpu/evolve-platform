import { createClient } from "@supabase/supabase-js";
import { sendEmail } from "./_sendEmail.js";
import { callerFrom, roleOf } from "./_adminAuth.js";

// Sends an email whose recipients, subject and HTML come from the browser.
// Because of that, it must never be open to anonymous callers — otherwise
// anyone could send any email from noreply@evolvedesign.academy.
//
// Who may send:
//   • admins (admin_users, anu_admins, anu_faculty — same check as
//     api/admin.js)  → any recipients
//   • any other signed-in user with a confirmed email → only to their own
//     address (e.g. the Anant student's "we've received your portfolio")
//   • everyone else → 401 / 403
//
// Callers send their Supabase access token as `Authorization: Bearer …`.

function serviceClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method not allowed" });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const { to, sender, subject, htmlContent } = body || {};

  if (!to || !subject || !htmlContent) {
    return res.status(400).json({ error: "missing required fields" });
  }

  // Support both array of objects [{email, name}] and array of strings
  const toEmails = Array.isArray(to)
    ? to.map(t => (typeof t === "string" ? t : t?.email))
    : [typeof to === "string" ? to : to?.email];

  if (!toEmails.length || toEmails.some(e => typeof e !== "string" || !e.trim())) {
    return res.status(400).json({ error: "missing required fields" });
  }

  // ── who is asking? ──────────────────────────────────────────────────
  const db = serviceClient();
  if (!db) {
    console.error("send-brevo-email: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set");
    return res.status(500).json({ error: "server misconfigured" });
  }
  let user;
  try {
    user = await callerFrom(db, req);
  } catch (err) {
    console.error("send-brevo-email auth error:", err.message);
    return res.status(500).json({ error: "server error" });
  }
  if (!user) return res.status(401).json({ error: "unauthorized" });

  let role = null;
  try {
    ({ role } = await roleOf(db, user));
  } catch (err) {
    console.error("send-brevo-email role error:", err.message);
    return res.status(500).json({ error: "server error" });
  }

  if (!role) {
    const own = user.email_confirmed_at ? user.email?.toLowerCase() : null;
    const onlySelf = own && toEmails.every(e => e.trim().toLowerCase() === own);
    if (!onlySelf) return res.status(403).json({ error: "forbidden" });
  }

  // ── send (unchanged) ────────────────────────────────────────────────
  const from = sender?.email || "noreply@evolvedesign.academy";
  const fromName = sender?.name || "evolve";

  try {
    await sendEmail({ from, fromName, to: toEmails, subject, html: htmlContent });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("send-brevo-email error:", err.message);
    return res.status(500).json({ error: "failed to send email" });
  }
}
