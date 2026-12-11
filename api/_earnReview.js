// Earn with evolve: approving / asking for changes on a submitted post.
//
// Two ways in, one decision path (decideSubmission):
//   • op "earn_review"  — public, gated by the submission's secret
//                         review_token. It's the page the Approve / Needs
//                         changes buttons in the content@ email open
//                         (src/pages/EarnReview.jsx, /earn-review/:id).
//   • op "earn_decide"  — admins, from Admin → "talent pool & platform".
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
const label = (s) => `${PLATFORM[s.platform] || s.platform} · ${FORMAT[s.format] || s.format}`;
const SITE = "https://www.evolvedesign.academy";

const PUBLIC_FIELDS = "id, user_id, platform, format, caption, video_url, draft_url, pdf_url, image_urls, status, admin_note, created_at, decided_at";

async function creatorOf(db, userId) {
  const { data } = await db.from("profiles").select("name, email").eq("id", userId).maybeSingle();
  return data || {};
}

export async function decideSubmission(db, id, decision, note, HttpError) {
  if (!["approved", "rejected", "review"].includes(decision)) throw new HttpError(400, "bad decision");
  const clean = String(note || "").trim().slice(0, 2000) || null;
  if (decision === "rejected" && !clean) throw new HttpError(400, "add a note on what to change");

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
      const paragraphs = approved
        ? [
            `Hi ${esc(first)},`,
            `Good news: your post (<b>${esc(label(s))}</b>) is approved.`,
            "Post it within 30 days and tag evolve. Your reward lands within 7 days of approval.",
            ...(clean ? [`A note from us: ${esc(clean)}`] : []),
            `You can see it any time under <b>Earn → Status</b> on <a href="${SITE}/app/earn" style="color:#FFD007">the platform</a>.`
          ]
        : [
            `Hi ${esc(first)},`,
            `Thanks for sending your post (<b>${esc(label(s))}</b>). Before it’s ready, we’d like a few changes:`,
            `<span style="display:block;padding:14px 16px;border-radius:12px;background:#2a2a2d;white-space:pre-line">${esc(clean)}</span>`,
            `Make the changes and send it again from <b>Earn → Upload</b> on <a href="${SITE}/app/earn" style="color:#FFD007">the platform</a>. Questions? Just reply to this email.`
          ];
      try {
        await sendEmail({
          from: "noreply@evolvedesign.academy",
          fromName: "Team evolve",
          to: me.email,
          subject: approved ? "Your post is approved 🎉" : "A few changes to your post",
          html: emailLayout({ title: approved ? "Your post is approved" : "A few changes needed", preheader: label(s), paragraphs })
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
