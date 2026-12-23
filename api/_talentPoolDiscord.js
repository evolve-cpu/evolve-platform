// New talent pool profile → a message in one Discord channel, through a
// channel webhook: DISCORD_TALENT_POOL_WEBHOOK_URL (unset = skipped).
// Called by op "talent_pool_joined" in api/admin.js, right after someone
// joins (TalentPool.jsx apply()).
// The message carries the person's email and resume, so keep that channel
// private to the team.
// The leading underscore keeps Vercel from deploying this as a function.

const SITE = (process.env.SITE_URL || "https://www.evolvedesign.academy").replace(/\/$/, "");

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// names and job titles are typed by users: keep them from rendering as markdown
const plain = (s) => String(s || "").trim().replace(/([\\*_~`|>[\]()#])/g, "\\$1");

function webUrl(v) {
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) && u.href.length <= 1000 ? u.href : null;
  } catch {
    return null;
  }
}

/** Posts the caller's new profile, at most once per person. */
export async function announceTalentPoolJoin(db, userId) {
  const url = (process.env.DISCORD_TALENT_POOL_WEBHOOK_URL || "").trim();
  if (!url) return { sent: false, skipped: "DISCORD_TALENT_POOL_WEBHOOK_URL not set" };

  // claim the stamp first, so two tabs can't post twice
  const { data: p, error } = await db
    .from("profiles")
    .update({ talent_pool_notified_at: new Date().toISOString() })
    .eq("id", userId)
    .eq("talent_pool_status", "approved")
    .is("talent_pool_notified_at", null)
    .select("name, email, username, career_stage, designation, company, stream, school_name, design_area, location, portfolio_link, portfolio_file_url, resume_link, resume_file_url")
    .maybeSingle();
  if (error) throw new Error(`talent pool notify: ${error.message}`);
  if (!p) return { sent: false };

  const working = p.career_stage === "working";
  const role = working
    ? [p.designation, p.company].filter(Boolean).join(" at ")
    : [p.stream, p.school_name].filter(Boolean).join(", ");
  const fields = [
    ["Email", p.email],
    [working ? "Work" : "Studies", role],
    ["Design area", p.design_area],
    ["Location", p.location]
  ]
    .filter(([, v]) => v)
    .map(([name, v]) => ({ name, value: clip(plain(v), 1000), inline: true }));
  const portfolio = webUrl(p.portfolio_link || p.portfolio_file_url);
  if (portfolio) fields.push({ name: "Portfolio", value: portfolio });
  const resume = webUrl(p.resume_link || p.resume_file_url);
  if (resume) fields.push({ name: "Resume", value: resume });

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Talent Pool",
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: "New talent pool profile",
            url: `${SITE}/admin/dashboard`,
            description: `**${clip(plain(p.name || p.username || "Someone"), 200)}** just joined the talent pool.`,
            color: 0xffd007,
            fields,
            timestamp: new Date().toISOString()
          }
        ]
      })
    });
    if (!res.ok) throw new Error(`discord ${res.status}: ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    // not posted: free the stamp so it can be sent again
    await db.from("profiles").update({ talent_pool_notified_at: null }).eq("id", userId);
    throw err;
  }
  return { sent: true };
}
