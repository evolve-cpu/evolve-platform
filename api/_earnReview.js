// Earn with evolve: approving / rejecting / asking for changes on a post.
//
// Statuses: "approved", "rejected" = needs changes (its original meaning,
// kept so older rows stay right), "declined" = a flat no
// (earn_submission_declined.sql).
//
// Two ways in, one decision path (decideSubmission):
//   • op "earn_review"  — public, gated by the submission's secret
//                         review_token. It's the page the Approve / Reject
//                         / Needs changes links in the content@ email open
//                         (src/pages/EarnReview.jsx, /earn-review/:id).
//   • op "earn_decide"  — admins, from Admin → "earn with evolve".
// Either way the creator gets an email with the outcome.
//
// review_token lives on earn_submissions (platform_earn_review.sql) and is
// not readable by the browser's own role, so a creator can't approve their
// own post.
import { sendEmail } from "./_sendEmail.js";
import { emailLayout, esc, firstNameOf } from "./_lifecycleEmails.js";

const PLATFORM = { instagram: "Instagram", linkedin: "LinkedIn", youtube: "YouTube" };
const FORMAT = {
  ig_post: "Post", ig_reel: "Reel", ig_story: "Story",
  li_post: "Text and image post", li_doc: "Document carousel", li_video: "Video", li_article: "Article or newsletter",
  yt_long: "Long-form video", yt_shorts: "Shorts"
};
export const submissionLabel = (s) => `${PLATFORM[s.platform] || s.platform} · ${FORMAT[s.format] || s.format}`;
const label = submissionLabel;
const SITE = "https://www.evolvedesign.academy";

const PUBLIC_FIELDS = "id, user_id, platform, format, caption, video_url, draft_url, pdf_url, image_urls, status, admin_note, created_at, decided_at";

async function creatorOf(db, userId) {
  const { data } = await db.from("profiles").select("name, email").eq("id", userId).maybeSingle();
  return data || {};
}

export async function decideSubmission(db, id, decision, note, HttpError) {
  if (!["approved", "rejected", "declined", "review"].includes(decision)) throw new HttpError(400, "bad decision");
  const clean = String(note || "").trim().slice(0, 2000) || null;
  if (decision === "rejected" && !clean) throw new HttpError(400, "add a note on what to change");
  if (decision === "declined" && !clean) throw new HttpError(400, "add a reason for the creator");

  const { data: s, error } = await db
    .from("earn_submissions")
    .update({ status: decision, admin_note: decision === "review" ? null : clean, decided_at: decision === "review" ? null : new Date().toISOString() })
    .eq("id", id)
    .select(PUBLIC_FIELDS)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!s) throw new HttpError(404, "submission not found");

  // tell the creator — they won't be checking the platform every day
  if (decision !== "review") {
    const me = await creatorOf(db, s.user_id);
    if (me.email) {
      const first = firstNameOf(me.name, me.email);
      const approved = decision === "approved";
      const button = (text) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 16px"><tr><td style="background:#FFD007;border-radius:12px">
          <a href="${SITE}/app/earn" style="display:inline-block;padding:14px 26px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#161616;text-decoration:none">${text}</a>
        </td></tr></table>`;
      // remarks typed by the team, in their own box
      const remarks = (heading) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td style="padding:16px 18px;background:#2a2a2d;border-radius:12px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#ffffff">
          <span style="display:block;margin-bottom:4px;font-size:12px;color:#9a9a9a">${heading}</span>${esc(clean).replace(/\n/g, "<br>")}
        </td></tr></table>`;
      const paragraphs = approved
        ? [
            `Hi ${esc(first)},`,
            `Good news: your post <b>${esc(label(s))}</b> is approved.`,
            ...(clean ? [remarks("A note from us")] : []),
            "Post it within 30 days and tag evolve. Your reward lands within 7 days of approval.",
            "Once it’s live, open Earn with evolve to add the link and screenshots of its reach. Add your bank details there too, if you haven’t yet, so we can send your reward.",
            button("Open Earn with evolve")
          ]
        : decision === "declined"
        ? [
            `Hi ${esc(first)},`,
            `Thanks for sending your post <b>${esc(label(s))}</b>. We won’t be approving this one, so it isn’t eligible for a reward.`,
            remarks("Why"),
            "You’re still in the creator program, and you can send a different post any time from Earn with evolve. Questions? Just reply to this email.",
            button("Open Earn with evolve")
          ]
        : [
            `Hi ${esc(first)},`,
            `Thanks for sending your post <b>${esc(label(s))}</b>. Before it’s ready, we’d like a few changes.`,
            remarks("What to change"),
            "Make the changes and send it again from Earn with evolve, in your account settings. Questions? Just reply to this email.",
            button("Send it again")
          ];
      const [subject, title] = {
        approved: ["Your post is approved 🎉", "Post approved!"],
        declined: ["Your post wasn’t approved", "Post not approved"],
        rejected: ["A few changes to your post", "Changes needed"]
      }[decision];
      try {
        await sendEmail({
          from: "noreply@evolvedesign.academy",
          fromName: "Team evolve",
          to: me.email,
          replyTo: "content@evolvedesign.academy",
          subject,
          html: emailLayout({ title, preheader: label(s), paragraphs })
        });
      } catch (err) {
        console.error("earn decision email failed:", err.message);
      }
    }
  }
  return { submission: s };
}

// the page behind the email buttons
export async function earnReviewPublic(db, body, HttpError) {
  const id = String(body.id || "");
  const token = String(body.token || "");
  if (!id || !token) throw new HttpError(400, "missing link details");
  const { data: s } = await db.from("earn_submissions").select(`${PUBLIC_FIELDS}, review_token`).eq("id", id).maybeSingle();
  if (!s || !s.review_token || s.review_token !== token) throw new HttpError(403, "this review link isn't valid");
  delete s.review_token;

  if (body.action === "decide") return decideSubmission(db, id, body.decision, body.note, HttpError);

  const me = await creatorOf(db, s.user_id);
  return { submission: s, creator: { name: me.name || null, email: me.email || null }, label: label(s) };
}
