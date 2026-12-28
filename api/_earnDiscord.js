// Earn with evolve → messages in one Discord channel, through a channel
// webhook: DISCORD_EARN_WEBHOOK_URL (unset = skipped).
// Called by op "earn_notify" in api/admin.js, right after the browser saved
// one of these (earn_bank_updates.sql):
//   submission  a post sent in for approval
//   update      links / reach screenshots added to an approved post
// Everything is read back from the database, so the browser only says which
// row. Bank details are never posted: they stay in Admin → "earn with evolve".
// The leading underscore keeps Vercel from deploying this as a function.
import { submissionLabel } from "./_earnReview.js";

const SITE = (process.env.SITE_URL || "https://www.evolvedesign.academy").replace(/\/$/, "");
const YELLOW = 0xffd007;
const GREEN = 0x47d764;

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// typed by users: keep it from rendering as markdown
const plain = (s) => String(s || "").trim().replace(/([\\*_~`|>[\]()#])/g, "\\$1");

function webUrl(v) {
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) && u.href.length <= 1000 ? u.href : null;
  } catch {
    return null;
  }
}

// each kind: which table holds the stamp, what to read, and the message
const KINDS = {
  submission: {
    table: "earn_submissions",
    stamp: "discord_notified_at",
    columns: "id, platform, format, caption, video_url, draft_url, pdf_url, image_urls",
    embed: (s, who) => ({
      title: "New post for approval",
      description: `**${who.name}** sent in **${submissionLabel(s)}**.`,
      color: YELLOW,
      fields: [
        ["Caption", clip(plain(s.caption), 1000)],
        ["Video", webUrl(s.video_url)],
        ["Draft", webUrl(s.draft_url)],
        ["PDF", webUrl(s.pdf_url)]
      ],
      image: webUrl(s.image_urls?.[0])
    })
  },
  update: {
    table: "earn_updates",
    stamp: "notified_at",
    columns: "id, links, image_urls, post:earn_submissions(platform, format)",
    embed: (u, who) => ({
      title: "Post update: links and reach",
      description: `**${who.name}** added to their approved post${u.post ? ` **${submissionLabel(u.post)}**` : ""}.`,
      color: GREEN,
      fields: [
        ["Links", clip((u.links || []).map(webUrl).filter(Boolean).join("\n"), 1000)],
        ["Screenshots", u.image_urls?.length ? String(u.image_urls.length) : ""]
      ],
      image: webUrl(u.image_urls?.[0])
    })
  }
};

/** Posts one of the caller's own rows, at most once. */
export async function announceEarn(db, userId, { kind, id }, HttpError) {
  const k = Object.hasOwn(KINDS, String(kind)) ? KINDS[kind] : null;
  if (!k || !/^[0-9a-f-]{36}$/i.test(String(id || ""))) throw new HttpError(400, "bad notification");
  const url = (process.env.DISCORD_EARN_WEBHOOK_URL || "").trim();
  if (!url) return { sent: false, skipped: "DISCORD_EARN_WEBHOOK_URL not set" };

  const mine = (q) => q.eq("id", id).eq("user_id", userId);
  // claim the stamp first, so two tabs can't post twice
  const { data: row, error } = await mine(db.from(k.table).update({ [k.stamp]: new Date().toISOString() }))
    .is(k.stamp, null)
    .select(k.columns)
    .maybeSingle();
  if (error) throw new Error(`earn notify: ${error.message}`);
  if (!row) return { sent: false };

  try {
    const { data: p } = await db.from("profiles").select("name, email, username").eq("id", userId).maybeSingle();
    const { image, fields, ...embed } = k.embed(row, { name: clip(plain(p?.name || p?.username || "Someone"), 200) });
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Earn with evolve",
        allowed_mentions: { parse: [] },
        embeds: [
          {
            ...embed,
            url: `${SITE}/admin/dashboard`,
            fields: [["Email", plain(p?.email)], ...fields].filter(([, v]) => v).map(([name, value]) => ({ name, value })),
            ...(image ? { image: { url: image } } : {}),
            timestamp: new Date().toISOString()
          }
        ]
      })
    });
    if (!res.ok) throw new Error(`discord ${res.status}: ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    // not posted: free the stamp so it can be sent again
    await mine(db.from(k.table).update({ [k.stamp]: null }));
    throw err;
  }
  return { sent: true };
}
