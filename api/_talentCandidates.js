// api/_talentCandidates.js
// Talent pool candidates: people who emailed the team about a job or
// internship (ops "candidate_save" / "candidate_invite" / "candidate_remove"
// in api/admin.js, Evolve admins only). Underscore prefix = not its own
// Vercel function.
//
// Saving creates their account with portfolio + resume attached. It never
// touches talent_pool_status: they're only listed once they sign in and tap
// "Join the pool" themselves (TalentPool.jsx apply()).

import { sendEmail } from "./_sendEmail.js";
import { ensureAccount } from "./_manualGrant.js";
import { firstNameOf, emailLayout, esc } from "./_lifecycleEmails.js";

const SITE = "https://www.evolvedesign.academy";
const REPLY_TO = "content@evolvedesign.academy";
const BUCKET = "portfolio-files";
const FOLDER = "candidates/"; // where CandidatesSection.jsx uploads
const FILE_MARK = `/storage/v1/object/public/${BUCKET}/${FOLDER}`;
const KINDS = ["portfolio", "resume"];
const DETAILS = ["school_name", "stream", "designation", "company", "location"];
const PROFILE_FIELDS = `id, name, email, account_type, career_stage, ${DETAILS.join(", ")}, talent_pool_status, portfolio_link, portfolio_file_url, resume_link, resume_file_url`;

const text = (v, max = 200) => String(v || "").trim().slice(0, max);

function webLink(v, kind) {
  const raw = text(v, 1000);
  if (!raw) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (/^https?:$/.test(u.protocol) && u.hostname.includes(".")) return u.href;
  } catch {
    /* falls through */
  }
  throw new Error(`the ${kind} link isn't a web address`);
}

// storage path of a file uploaded for a candidate, null for anything else
function candidatePath(url) {
  const at = String(url || "").indexOf(FILE_MARK);
  return at < 0 ? null : decodeURIComponent(url.slice(at + FILE_MARK.length - FOLDER.length));
}

async function removeFiles(db, urls) {
  const paths = urls.map(candidatePath).filter(Boolean);
  if (!paths.length) return;
  const { error } = await db.storage.from(BUCKET).remove(paths);
  if (error) console.error("candidate files not removed:", error.message);
}

async function hasSignedIn(db, userId) {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data?.user) throw new Error(error?.message || "account not found");
  return !!data.user.last_sign_in_at;
}

async function candidateRow(db, userId) {
  const { data, error } = await db.from("talent_candidates").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`${error.message} (has talent_candidates.sql run?)`);
  return data;
}

// body: { email, name, career_stage?, school_name?, stream?, designation?, company?, location?,
//         portfolio_link? | portfolio_file_url?, resume_link? | resume_file_url? }
// An account we made that nobody has signed in to yet takes whatever is sent
// (so typos can be fixed by saving again). Anyone else's account only gets
// its empty fields filled in.
export async function saveCandidate(db, body, adminEmail) {
  const uploads = KINDS.map((k) => body[`${k}_file_url`]).filter(Boolean);
  try {
    const email = text(body.email).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("not an email address");
    if (uploads.some((u) => !candidatePath(u))) throw new Error("bad file");
    const links = Object.fromEntries(KINDS.map((k) => [k, webLink(body[`${k}_link`], k)]));
    // fails before an account is made if the migration hasn't run
    await candidateRow(db, "00000000-0000-0000-0000-000000000000");

    const { profile: account, created } = await ensureAccount(db, email, text(body.name, 120));
    const before = await candidateRow(db, account.id);
    const { data: p, error } = await db.from("profiles").select(PROFILE_FIELDS).eq("id", account.id).single();
    if (error) throw new Error(error.message);
    if (p.account_type === "company") throw new Error("this email belongs to a company account");

    const accountCreated = before ? before.account_created : created;
    const { error: rowErr } = await db
      .from("talent_candidates")
      .upsert({ user_id: p.id, account_created: accountCreated, added_by: before?.added_by || adminEmail }, { onConflict: "user_id" });
    if (rowErr) throw new Error(rowErr.message);

    const ours = accountCreated && !(await hasSignedIn(db, p.id));
    const patch = {};
    const kept = [];
    const replaced = [];

    const name = text(body.name, 120);
    if (name && name !== p.name && (ours || !p.name)) patch.name = name;
    for (const f of DETAILS) {
      const v = text(body[f]);
      if (v && (ours || !p[f])) patch[f] = v;
    }
    if (["student", "working"].includes(body.career_stage) && (ours || !p.career_stage)) {
      patch.career_stage = body.career_stage;
      patch.career_stage_at = new Date().toISOString();
    }
    for (const k of KINDS) {
      const file = body[`${k}_file_url`] || null;
      const link = file ? null : links[k];
      if (!file && !link) continue;
      if (!ours && (p[`${k}_link`] || p[`${k}_file_url`])) {
        kept.push(k);
        continue;
      }
      if (p[`${k}_file_url`] && p[`${k}_file_url`] !== file) replaced.push(p[`${k}_file_url`]);
      patch[`${k}_file_url`] = file;
      patch[`${k}_link`] = link;
    }
    // shows as its own source in the platform report's sign-ups
    if (created) patch.signup_method = "invited";

    if (Object.keys(patch).length) {
      const { error: upErr } = await db.from("profiles").update(patch).eq("id", p.id);
      if (upErr) throw new Error(upErr.message);
    }
    await removeFiles(db, [...replaced, ...kept.map((k) => body[`${k}_file_url`]).filter(Boolean)]);
    return { ok: true, user_id: p.id, created, kept, in_pool: p.talent_pool_status === "approved" };
  } catch (err) {
    await removeFiles(db, uploads);
    throw err;
  }
}

function inviteEmail(p, accountCreated) {
  const missing = KINDS.filter((k) => !p[`${k}_link`] && !p[`${k}_file_url`]);
  const button = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:#FFD007;border-radius:12px">
          <a href="${SITE}/signin" style="display:inline-block;padding:14px 26px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#161616;text-decoration:none">See your profile</a>
        </td></tr></table>`;
  const paragraphs = [
    `Hi ${esc(firstNameOf(p.name, p.email))},`,
    "Thank you for writing to us about an opportunity.",
    accountCreated
      ? "We’ve set up a profile for you on evolve, where hiring teams discover designers through our talent pool."
      : "You’re already on evolve, so we’d love to have you in our talent pool, where hiring teams discover designers.",
    missing.length
      ? `Sign in, add your ${missing.join(" and ")}, and tap <b>Join the pool</b>.`
      : "Your portfolio and resume are already there. Sign in, check that everything looks right, and tap <b>Join the pool</b>.",
    `Sign in with <b>${esc(p.email)}</b>, using Google or a code we’ll email you. No password needed.`,
    button,
    `<span style="font-size:13px;color:#a3a3a3">You won’t be listed in the talent pool until you join. ${
      accountCreated ? "Don’t want this profile? Reply to this email and we’ll delete it." : "Not interested? You can ignore this email."
    }</span>`
  ];
  return {
    subject: accountCreated ? "Your evolve profile is ready" : "Join the evolve talent pool",
    html: emailLayout({
      title: accountCreated ? "Your profile is ready" : "Join the talent pool",
      preheader: "Check your profile and join the talent pool.",
      paragraphs
    })
  };
}

// body: { user_id }
export async function inviteCandidate(db, body) {
  const row = await candidateRow(db, String(body.user_id || ""));
  if (!row) throw new Error("candidate not found");
  const { data: p, error } = await db.from("profiles").select(PROFILE_FIELDS).eq("id", row.user_id).single();
  if (error) throw new Error(error.message);
  if (p.talent_pool_status === "approved") throw new Error("already in the talent pool");
  if (p.talent_pool_status === "rejected") throw new Error("was not approved for the pool earlier, move them back to review first");

  await sendEmail({
    from: "noreply@evolvedesign.academy",
    fromName: "Team evolve",
    to: p.email,
    replyTo: REPLY_TO,
    ...inviteEmail(p, row.account_created)
  });
  const { error: stampErr } = await db
    .from("talent_candidates")
    .update({ invited_at: new Date().toISOString(), invite_count: row.invite_count + 1 })
    .eq("user_id", row.user_id);
  if (stampErr) throw new Error(`email sent, but couldn't mark it: ${stampErr.message}`);
  return { ok: true };
}

// body: { user_id }. Deletes the account only if we made it and nobody has
// ever signed in to it; otherwise just takes them off the candidates list.
export async function removeCandidate(db, body) {
  const row = await candidateRow(db, String(body.user_id || ""));
  if (!row) throw new Error("candidate not found");

  if (!row.account_created || (await hasSignedIn(db, row.user_id))) {
    const { error } = await db.from("talent_candidates").delete().eq("user_id", row.user_id);
    if (error) throw new Error(error.message);
    return { ok: true, account_deleted: false };
  }

  const { data: p } = await db.from("profiles").select("portfolio_file_url, resume_file_url").eq("id", row.user_id).maybeSingle();
  const { error: profErr } = await db.from("profiles").delete().eq("id", row.user_id);
  if (profErr) throw new Error(profErr.message);
  const { error: authErr } = await db.auth.admin.deleteUser(row.user_id);
  if (authErr) throw new Error(authErr.message);
  await removeFiles(db, [p?.portfolio_file_url, p?.resume_file_url]);
  return { ok: true, account_deleted: true };
}
