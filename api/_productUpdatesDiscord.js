// Product update → a message in the team's Discord channel, through a
// channel webhook: DISCORD_PRODUCT_UPDATES_WEBHOOK_URL.
// Called by op "product_update_post" in api/admin.js (Admin → "product
// updates"). Table: supabase/migrations/product_updates.sql.
// The leading underscore keeps Vercel from deploying this as a function.

const SITE = (process.env.SITE_URL || "https://www.evolvedesign.academy").replace(/\/$/, "");
const KINDS = {
  feature: ["New feature", 0xffd007],
  improvement: ["Improvement", 0xa35bfb],
  fix: ["Fix", 0x22c55e]
};

// "/challenges" → the live site; anything that isn't a web address is dropped
function webUrl(v) {
  if (!v) return undefined;
  try {
    const u = new URL(v, SITE);
    return /^https?:$/.test(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** Posts one saved update, at most once. */
export async function postProductUpdate(db, id, email) {
  const url = (process.env.DISCORD_PRODUCT_UPDATES_WEBHOOK_URL || "").trim();
  if (!url) throw new Error("DISCORD_PRODUCT_UPDATES_WEBHOOK_URL is not set on the server");
  if (!id) throw new Error("update id required");

  // claim it first, so two clicks can't post twice
  const { data: u, error } = await db
    .from("product_updates")
    .update({ posted_at: new Date().toISOString(), posted_by: email })
    .eq("id", id)
    .is("posted_at", null)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!u) throw new Error("This update was already posted, or no longer exists.");

  const [label, color] = KINDS[u.kind] || KINDS.feature;
  const date = new Date(`${u.released_on}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });
  const link = webUrl(u.link);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Product updates",
        allowed_mentions: { parse: [] },
        embeds: [
          {
            author: { name: label },
            title: u.title,
            url: link,
            description: [u.summary, link].filter(Boolean).join("\n\n") || undefined,
            color,
            footer: { text: `Live since ${date}` }
          }
        ]
      })
    });
    if (!res.ok) throw new Error(`Discord said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    // not posted: back to draft so it can be sent again
    await db.from("product_updates").update({ posted_at: null, posted_by: null }).eq("id", id);
    throw err;
  }
  return { sent: true };
}
