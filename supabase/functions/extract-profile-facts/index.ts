// Profile Facts — pulls plain, checkable FACTS out of a user's resume +
// portfolio (already scraped into profiles.extracted_profile by
// extract-profile-data — nothing is re-scraped here). Every fact comes with
// where it was found, the exact evidence text, and how the AI decided, so
// the team can tick correct / wrong in the admin "profile facts" tab.
//
// Separate from analyze-profile-data on purpose: the live AI profile is
// untouched. Reading logic (text budgets, labelled images, PDFs via the
// Files API, linked work) mirrors that function so both see the same input.
//
// Admin-only: the caller's Supabase session must belong to an admin_users
// email. Writes one row to profile_facts per run.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as encodeBase64 } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MISTRAL_API_KEY = Deno.env.get("MISTRAL_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("FACTS_GEMINI_MODEL") ?? Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const MISTRAL_MODEL = Deno.env.get("MISTRAL_MODEL") ?? "mistral-small-latest";
const AI_PROVIDER = (Deno.env.get("AI_PROVIDER") ?? "auto").toLowerCase();
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

const SERVICE_ROLE_KEY = (() => {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (legacy) return legacy;
  const newKeys = Deno.env.get("SUPABASE_SECRET_KEYS") ?? "";
  if (newKeys) {
    try {
      const parsed = JSON.parse(newKeys);
      return parsed?.service_role ?? parsed?.v1?.service_role ?? "";
    } catch { return ""; }
  }
  return "";
})();

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const DB_HEADERS = {
  "apikey": SERVICE_ROLE_KEY,
  "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MAX_IMAGES_GEMINI = 30; // images are fetched small (see smallImageUrl); the byte caps below are the real limit
const MAX_IMAGES_MISTRAL = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 13 * 1024 * 1024; // stays under Gemini's 20 MB request once base64-encoded
const TEXT_BUDGET = { portfolio: 80000, resume: 16000, outlinks: 10000 };
const OUTLINK_TEXT_CHARS = 2500;
const MAX_PDF_BYTES = 50 * 1024 * 1024;

type ExtractedProfile = {
  portfolio?: {
    source_url?: string;
    file?: boolean;
    is_pdf?: boolean;
    pages?: Array<{ text?: string; url?: string; screenshot_urls?: string[] }>;
    note?: string;
    pages_unread?: string[]; // site pages found but not read (time limit / failed)
    files?: Array<{ url: string; kind: string; found_on: string; resume?: boolean; status: string; text?: string; note?: string }>; // PDFs, decks, videos… linked on the site
    // added by extract-profile-data from the full page code (older scrapes don't have these)
    contact_links?: { emails?: string[]; phones?: string[]; socials?: Array<{ platform: string; url: string }> };
    photo_candidates?: Array<{ url: string; alt: string; page: string }>;
  };
  resume?: { source_url?: string; file?: boolean; is_pdf?: boolean; text?: string; note?: string };
  outlinks?: Array<{ url: string; type: string; found_in?: string; status: string; title?: string | null; text?: string; image_urls?: string[]; note?: string; tools?: string[]; project_links?: string[]; profile?: { name: string; name_match: boolean | null; text: string; photo_url: string | null } }>;
  outlinks_summary?: Record<string, number>;
};

/* ── auth: caller must be an Evolve admin ───────────────────────────────── */

async function callerIsAdmin(req: Request): Promise<{ ok: boolean; email?: string }> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return { ok: false };
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` } });
  if (!u.ok) return { ok: false };
  const user = await u.json();
  const email = String(user?.email ?? "").toLowerCase();
  if (!email || !user?.email_confirmed_at) return { ok: false };
  const a = await fetch(`${SUPABASE_URL}/rest/v1/admin_users?email=eq.${encodeURIComponent(email)}&select=email`, { headers: DB_HEADERS });
  const rows = a.ok ? await a.json() : [];
  return { ok: Array.isArray(rows) && rows.length > 0, email };
}

async function dbFetchProfile(userId: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=extracted_profile,email,name`, { headers: DB_HEADERS });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

/* ── input: same as analyze-profile-data ────────────────────────────────── */

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n[…truncated]` : s);

// Image addresses inside page text eat the text budget (images are listed and
// attached separately), so only the image's name is kept.
const withoutImageUrls = (s: string) => s.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt ? `[${alt}]` : ""));

// Shares the budget between pages: short pages are kept whole and long ones
// split what's left, so a long home page can't push the project pages out.
function sharePages(texts: string[], budget: number): string[] {
  const out = [...texts];
  const order = texts.map((_, i) => i).sort((a, b) => texts[a].length - texts[b].length);
  let left = budget;
  order.forEach((i, n) => {
    const share = Math.floor(left / (order.length - n));
    out[i] = clip(texts[i], share);
    left -= Math.min(texts[i].length, share);
  });
  return out;
}

function buildRawText(extracted: ExtractedProfile): string {
  const pages = (extracted?.portfolio?.pages ?? []).filter((p) => p.text);
  const pageTexts = sharePages(pages.map((p) => withoutImageUrls(p.text!)), TEXT_BUDGET.portfolio);
  const portfolio = pages.map((p, i) => `--- Portfolio page: ${p.url} ---\n${pageTexts[i]}`);
  if (extracted?.portfolio?.note) portfolio.push(`Portfolio note: ${extracted.portfolio.note}`);
  const resume: string[] = [];
  if (extracted?.resume?.text) resume.push(`--- Resume ---\n${extracted.resume.text}`);
  if (extracted?.resume?.note) resume.push(`Resume note: ${extracted.resume.note}`);
  for (const f of extracted?.portfolio?.files ?? []) {
    if (f.resume && f.text) resume.push(`--- Resume (PDF on website) ${fileName(f.url)} ---\n${f.text}`);
  }
  // resume first — it's the main source for work, education and dates
  const parts = [clip(resume.join("\n\n"), TEXT_BUDGET.resume), portfolio.join("\n\n")];
  const outlinks = extracted?.outlinks ?? [];
  if (outlinks.length) {
    const lines = [`--- Linked work: links found in the resume/portfolio, each one opened by the system ---`];
    outlinks.forEach((o, i) => {
      lines.push(
        [
          `[L${i + 1}] ${o.type} — ${o.url}`,
          `Found in: ${o.found_in ?? "?"} | Status: ${o.status}${o.note ? ` (${o.note})` : ""}`,
          o.title ? `Title: ${o.title}` : "",
          o.profile ? "(full profile text is in the platform profiles section)" : o.text ? clip(o.text, OUTLINK_TEXT_CHARS) : "",
        ].filter(Boolean).join("\n"),
      );
    });
    parts.push(clip(lines.join("\n\n"), TEXT_BUDGET.outlinks));
  }
  // the person's own Behance/Dribbble profiles get their own section, outside
  // the linked-work budget, so they're never cut off
  const profiles = outlinks.filter((o) => o.status === "opened" && o.profile);
  for (const o of profiles) {
    parts.push(
      [
        `--- ${platformName(o.type)} profile: ${o.url} (source label: "${platformName(o.type)} profile") ---`,
        `Name shown there: ${o.profile!.name || "?"}${o.profile!.name_match === false ? " — WARNING: differs from the account name; use this profile only if other evidence shows it's the same person" : ""}`,
        clip(o.profile!.text, 5000),
      ].join("\n"),
    );
  }
  const files = extracted?.portfolio?.files ?? [];
  if (files.length) {
    parts.push(
      [
        `--- Files linked on their website (PDFs are also attached whole as "Linked PDF <name>" — read them; source label "Linked PDF <name>" or "Linked file <name>") ---`,
        ...files.map((f) => [`${f.resume ? "RESUME " : ""}${f.kind}: ${fileName(f.url)} — ${f.url} (on ${f.found_on})${f.note ? ` — ${f.note}` : ""}`, f.text && !f.resume ? clip(f.text, 4000) : f.resume ? "(text is in the Resume section above)" : ""].filter(Boolean).join("\n")),
      ].join("\n\n"),
    );
  }
  const known = knownProjects(extracted);
  if (known.length) {
    parts.push(
      [
        `--- Project checklist: projects known to exist, from their own project links. Every one must be covered in "projects". ---`,
        ...known.map((k) => `${k.id}: ${k.title} — ${k.url} (source label: "${k.source}")`),
      ].join("\n"),
    );
  }
  const projectTools = outlinks.filter((o) => o.tools?.length);
  if (projectTools.length) {
    parts.push(
      [
        `--- Tools credited on Behance projects (source label: "Behance project <title>") ---`,
        ...projectTools.map((o) => `${o.title || o.url}: ${o.tools!.join(", ")}`),
      ].join("\n"),
    );
  }
  // contact + social links pulled from the whole page code by the scraper —
  // never clipped, since footers are exactly what text truncation cuts off
  const c = extracted?.portfolio?.contact_links;
  if (c && (c.emails?.length || c.phones?.length || c.socials?.length)) {
    parts.push(
      [
        `--- Contact & social links found in the portfolio's page code (source label: "Portfolio page code") ---`,
        `These are the exact links behind the site's email/phone/social buttons and icons, including ones shown only as an icon or a label like "LINKEDIN".`,
        c.emails?.filter((e) => !isPlaceholderEmail(e)).length ? `Emails: ${c.emails.filter((e) => !isPlaceholderEmail(e)).join(", ")}` : "",
        c.phones?.length ? `Phones: ${c.phones.join(", ")}` : "",
        ...(c.socials ?? []).map((x) => `${x.platform}: ${x.url}`),
      ].filter(Boolean).join("\n"),
    );
  }
  const pageImgs = pageImages(extracted);
  if (pageImgs.length) {
    parts.push(
      [
        `--- Images on the portfolio pages (in page order). Each is attached as an image labelled "Page image N". Many designers put their name, photo, bio and experience INSIDE images — read them. ---`,
        ...pageImgs.map((p, i) => `Page image ${i + 1}: ${p.url} (on ${p.page})`),
      ].join("\n"),
    );
  }
  const photos = photoCandidates(extracted);
  if (photos.length) {
    parts.push(
      [
        `--- Possible photos of the person (image name/alt text suggests a portrait); the first ones are attached as images labelled "Photo candidate N" ---`,
        ...photos.map((p, i) => `Photo candidate ${i + 1}: ${p.url} (alt: "${p.alt}", on ${p.page})`),
      ].join("\n"),
    );
  }
  return parts.filter((p) => p.trim()).join("\n\n");
}

// Every project we know exists, from the links themselves: all work on their
// Behance/Dribbble profile + the website's own project pages. The AI gets it as
// a numbered checklist, and addMissingProjects() adds whatever it left out.
type KnownProject = { id: string; title: string; url: string; source: string };
function knownProjects(extracted: ExtractedProfile): KnownProject[] {
  const out: KnownProject[] = [];
  const seen = new Set<string>();
  const add = (rawUrl: string, source: string) => {
    let u: URL;
    try {
      u = new URL(rawUrl);
    } catch {
      return;
    }
    const segs = u.pathname.split("/").filter(Boolean);
    const work = u.pathname.match(/\/(?:gallery|shots)\/(\d+)/)?.[1];
    const key = work ?? u.hostname + u.pathname.replace(/\/+$/, "").toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    let slug = segs[0] === "gallery" ? segs[2] ?? "" : segs[segs.length - 1] ?? "";
    try {
      slug = decodeURIComponent(slug);
    } catch { /* keep as is */ }
    const title = slug.replace(/^\d+-/, "").replace(/\.html?$/i, "").replace(/[-_]+/g, " ").trim();
    if (title) out.push({ id: `P${out.length + 1}`, title, url: rawUrl, source });
  };
  for (const p of extracted?.portfolio?.pages ?? []) {
    if (p.text && /\/(projects?|works?|case-stud(?:y|ies)|portfolio)\/[^/]+\/?$/i.test((p.url ?? "").split(/[?#]/)[0])) add(p.url!, `Portfolio page ${p.url}`);
  }
  for (const o of extracted?.outlinks ?? []) {
    if (!o.profile || o.profile.name_match === false) continue;
    for (const url of (o.project_links ?? []).slice(0, 30)) add(url, `${platformName(o.type)} profile`);
  }
  return out;
}

function addMissingProjects(list: Client[], known: KnownProject[]): Client[] {
  const norm = (s?: string) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const covered = new Set(list.flatMap((p) => (p.refs ?? "").toUpperCase().match(/P\d+/g) ?? []));
  const missing = known.filter((k) =>
    !covered.has(k.id) &&
    !list.some((p) => (p.url && p.url === k.url) || norm(p.name) === norm(k.title) || norm(p.evidence) === norm(k.title))
  );
  return [
    ...list.map(({ refs: _r, ...p }) => p),
    ...missing.map((k) => ({ name: k.title, url: k.url, project: "", relationship: "unclear", source: k.source, evidence: k.title })),
  ];
}

const platformName = (type: string) => (type.startsWith("behance") ? "Behance" : "Dribbble");

// the site's best guess first, then the Behance/Dribbble profile pictures
// (skipped when the name there doesn't match), then the site's other guesses
function photoCandidates(extracted: ExtractedProfile): Array<{ url: string; alt: string; page: string }> {
  const site = extracted?.portfolio?.photo_candidates ?? [];
  const platform = (extracted?.outlinks ?? [])
    .filter((o) => o.profile?.photo_url && o.profile.name_match !== false)
    .map((o) => ({ url: o.profile!.photo_url!, alt: `${platformName(o.type)} profile photo of ${o.profile!.name}`, page: o.url }));
  return [...site.slice(0, 1), ...platform, ...site.slice(1)];
}

// template leftovers like your@email.com / name@example.com are not the person's email
function isPlaceholderEmail(e: string): boolean {
  return /^(your|you|name|email|mail|hello|info|user|example|test|yourname|youremail|someone)@(email|example|domain|mail|yourdomain|website|company|gmail)\.(com|org|net)$/i.test(e.trim()) ||
    /@(example|domain|yourdomain)\.(com|org|net)$/i.test(e.trim());
}

const MAX_PAGE_IMAGES = 24;
// Ask image CDNs that support it for a ~1000px copy, so many images fit the budget.
function smallImageUrl(u: URL): URL {
  if (u.hostname.endsWith("framerusercontent.com")) {
    u.searchParams.delete("width");
    u.searchParams.delete("height");
    u.searchParams.set("scale-down-to", "1024");
  } else if (u.hostname.endsWith("squarespace-cdn.com")) {
    u.searchParams.set("format", "1000w");
  } else if (u.hostname.endsWith("cdn.myportfolio.com") || u.hostname.endsWith("mir-s3-cdn-cf.behance.net")) {
    // already web-sized
  } else if (u.hostname.endsWith("cloudinary.com") && u.pathname.includes("/upload/") && !/\/upload\/[^/]*w_\d+/.test(u.pathname)) {
    u.pathname = u.pathname.replace("/upload/", "/upload/w_1000,c_limit/");
  }
  return u;
}

// Images that are part of the page content (from the rendered markdown).
// Name, photo, bio and experience are often baked into images (common on
// Framer), so the AI must see them. Picked fairly: about/home pages first,
// then one image from every page per round, so no page is left out.
function pageImages(extracted: ExtractedProfile): Array<{ url: string; page: string }> {
  const seen = new Set<string>();
  const perPage: Array<{ page: string; imgs: string[]; rank: number }> = [];
  for (const p of extracted?.portfolio?.pages ?? []) {
    const imgs: string[] = [];
    for (const m of (p.text ?? "").matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) {
      let u: URL;
      try {
        u = new URL(m[1], p.url);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol) || /\.(svg|gif|ico)(\?|$)/i.test(u.pathname) || /(logo|icon|favicon|sprite|arrow|badge)/i.test(u.pathname)) continue;
      const w = Number(u.searchParams.get("width") || u.searchParams.get("w") || 0);
      const h = Number(u.searchParams.get("height") || u.searchParams.get("h") || 0);
      if ((w && w < 300) || (h && h < 300)) continue; // icons, tool logos, social buttons
      const key = u.origin + u.pathname;
      if (seen.has(key)) continue;
      seen.add(key);
      imgs.push(smallImageUrl(u).href);
    }
    if (imgs.length) perPage.push({ page: p.url ?? "", imgs, rank: /\/(about|about-me|me|bio|profile|resume|cv|contact|info)(\/|\.html?)?(\?|#|$)/i.test(p.url ?? "") ? 0 : perPage.length === 0 ? 1 : 2 });
  }
  perPage.sort((a, b) => a.rank - b.rank); // about pages, then the home page, then the rest (stable)
  const out: Array<{ url: string; page: string }> = [];
  // about/home pages give their first 4 images up front (hero, intro, experience)
  for (const pg of perPage.filter((x) => x.rank < 2)) for (const url of pg.imgs.splice(0, 4)) out.push({ url, page: pg.page });
  for (let round = 0; out.length < MAX_PAGE_IMAGES && perPage.some((x) => x.imgs.length > round); round++) {
    for (const pg of perPage) {
      if (out.length >= MAX_PAGE_IMAGES) break;
      if (pg.imgs[round]) out.push({ url: pg.imgs[round], page: pg.page });
    }
  }
  return out.slice(0, MAX_PAGE_IMAGES);
}

// how many content images the pages had in total (to show what was left out)
function countPageImages(extracted: ExtractedProfile): number {
  const seen = new Set<string>();
  for (const p of extracted?.portfolio?.pages ?? []) for (const m of (p.text ?? "").matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) seen.add(m[1]);
  return seen.size;
}

type LabeledImage = { url: string; label: string };
function collectImages(extracted: ExtractedProfile, cap: number): LabeledImage[] {
  const groups: LabeledImage[][] = [];
  for (const p of extracted?.portfolio?.pages ?? []) {
    const urls = p.screenshot_urls ?? [];
    if (urls.length) groups.push(urls.map((url, i) => ({ url, label: `Portfolio page ${p.url} — screenshot ${i + 1} — ${url}` })));
  }
  (extracted?.outlinks ?? []).forEach((o, i) => {
    const urls = o.status === "opened" ? o.image_urls ?? [] : [];
    if (urls.length) groups.push(urls.map((url, j) => ({ url, label: `Linked work [L${i + 1}] ${o.title || o.url} (${o.type}) — image ${j + 1}` })));
  });
  // likely portraits first, so the photo fact is checked against the actual image
  const out: LabeledImage[] = photoCandidates(extracted)
    .slice(0, 3)
    .map((p, i) => ({ url: p.url, label: `Photo candidate ${i + 1}${/ profile photo of /.test(p.alt) ? ` (${p.alt})` : ""} — ${p.url}` }));
  // then the page's own content images (name/photo/bio often live in these)
  pageImages(extracted).forEach((p, i) => {
    if (out.length < cap && !out.some((o) => o.url === p.url)) out.push({ url: p.url, label: `Page image ${i + 1} — ${p.url}` });
  });
  for (let round = 0; out.length < cap && groups.some((g) => g.length > round); round++) {
    for (const g of groups) {
      if (out.length >= cap) break;
      if (g[round]) out.push(g[round]);
    }
  }
  return out;
}

const fileName = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").pop() || url);
  } catch {
    return url;
  }
};

function collectPdfDocs(extracted: ExtractedProfile): Array<{ label: string; url: string }> {
  const docs: Array<{ label: string; url: string }> = [];
  const isPdfFile = (x?: { source_url?: string; file?: boolean; is_pdf?: boolean }) =>
    !!x?.source_url && (x.is_pdf ?? /\.pdf(\?|$)/i.test(x.source_url)) && (x.file ?? x.source_url.includes("/storage/v1/object/"));
  if (isPdfFile(extracted?.resume)) docs.push({ label: "Resume (PDF)", url: extracted.resume!.source_url! });
  if (isPdfFile(extracted?.portfolio)) docs.push({ label: "Portfolio (PDF)", url: extracted.portfolio!.source_url! });
  // PDFs linked on their website — read page by page by the AI, images included
  // (a resume PDF found there always goes, on top of 3 others)
  const sitePdfs = (extracted?.portfolio?.files ?? []).filter((f) => f.kind === "pdf" && f.status !== "failed" && f.status !== "not_readable");
  sitePdfs.filter((f) => f.resume).forEach((f) => docs.push({ label: `Resume (PDF on website) ${fileName(f.url)}`, url: f.url }));
  sitePdfs.filter((f) => !f.resume).slice(0, 3).forEach((f) => docs.push({ label: `Linked PDF ${fileName(f.url)}`, url: f.url }));
  return docs;
}

async function pdfToPart(doc: { label: string; url: string }): Promise<unknown | null> {
  try {
    const src = await fetch(doc.url);
    const size = Number(src.headers.get("content-length") || 0);
    if (!src.ok || !src.body || !size || size > MAX_PDF_BYTES) {
      await src.body?.cancel();
      return null;
    }
    const start = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${GEMINI_API_KEY}`, {
      method: "POST",
      headers: {
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(size),
        "X-Goog-Upload-Header-Content-Type": "application/pdf",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: doc.label } }),
    });
    const uploadUrl = start.headers.get("x-goog-upload-url");
    if (!start.ok || !uploadUrl) {
      await src.body.cancel();
      return null;
    }
    const done = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Length": String(size), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
      body: src.body,
    });
    if (!done.ok) return null;
    const uri = (await done.json())?.file?.uri;
    return uri ? { fileData: { mimeType: "application/pdf", fileUri: uri } } : null;
  } catch {
    return null;
  }
}

/* Images go to Gemini's Files API, streamed straight from the source URL —
   the worker never holds them in memory or base64-encodes them (that was
   ~3× the image bytes in RAM and caused WORKER_RESOURCE_LIMIT). Same images,
   same order, same labels and same size limits as before, so the AI sees
   exactly the same input. Gemini auto-deletes these files after 48 h.
   If an upload fails, that one image falls back to the old inline way. */
type LoadedImage = { label: string; url: string; mimeType: string; bytes: number; fileUri?: string; data?: string };

function imageMime(contentType: string | null, url: string): string {
  const ct = (contentType || "").split(";")[0].trim().toLowerCase();
  if (ct.startsWith("image/")) return ct;
  const ext = (url.split("?")[0].match(/\.(png|jpe?g|webp|gif|heic|heif|avif)$/i)?.[1] || "").toLowerCase();
  return ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext ? `image/${ext}` : ct || "image/png";
}

// resumable upload; body can be a stream (no buffering) or bytes
async function uploadToGemini(body: ReadableStream<Uint8Array> | Uint8Array, size: number, mimeType: string, name: string): Promise<string | null> {
  const start = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${GEMINI_API_KEY}`, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: name.slice(0, 120) } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  await start.body?.cancel();
  if (!start.ok || !uploadUrl) return null;
  const done = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Length": String(size), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body,
  });
  if (!done.ok) {
    await done.body?.cancel();
    return null;
  }
  return (await done.json())?.file?.uri ?? null;
}

async function loadOneImage(img: LabeledImage): Promise<LoadedImage | null> {
  try {
    const res = await fetch(img.url);
    const declared = Number(res.headers.get("content-length") || 0);
    if (!res.ok || !res.body || declared > MAX_IMAGE_BYTES) {
      await res.body?.cancel(); // never pull an over-limit file into memory
      return null;
    }
    const mimeType = imageMime(res.headers.get("content-type"), img.url);
    if (declared && GEMINI_API_KEY) {
      // size known → stream it through without buffering
      const uri = await uploadToGemini(res.body, declared, mimeType, img.label);
      if (uri) return { label: img.label, url: img.url, mimeType, bytes: declared, fileUri: uri };
      // stream is used up — fetch again for the inline fallback
      return await inlineImage(img);
    }
    // size unknown → read it (capped), then upload the bytes (still no base64)
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return null;
    const uri = GEMINI_API_KEY ? await uploadToGemini(bytes, bytes.length, mimeType, img.label) : null;
    if (uri) return { label: img.label, url: img.url, mimeType, bytes: bytes.length, fileUri: uri };
    return { label: img.label, url: img.url, mimeType, bytes: bytes.length, data: encodeBase64(bytes) };
  } catch {
    return null;
  }
}

// the old way, kept only as a per-image fallback
async function inlineImage(img: LabeledImage): Promise<LoadedImage | null> {
  try {
    const res = await fetch(img.url);
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return null;
    return { label: img.label, url: img.url, mimeType: imageMime(res.headers.get("content-type"), img.url), bytes: bytes.length, data: encodeBase64(bytes) };
  } catch {
    return null;
  }
}

async function loadImages(list: LabeledImage[]): Promise<LoadedImage[]> {
  // 4 at a time, in priority order, stopping at the same byte budget as before
  const out: LoadedImage[] = [];
  let total = 0;
  for (let i = 0; i < list.length && total < MAX_TOTAL_IMAGE_BYTES; i += 4) {
    const batch = await Promise.all(list.slice(i, i + 4).map(loadOneImage));
    for (const img of batch) {
      if (!img || total + img.bytes > MAX_TOTAL_IMAGE_BYTES) continue;
      total += img.bytes;
      out.push(img);
    }
  }
  return out;
}

/* ── the facts prompt + schema ──────────────────────────────────────────── */

const SYSTEM_PROMPT = `You extract FACTS about a designer from their resume and portfolio for Evolve, a design education platform. A human reviewer will check every fact against the source, so your job is accuracy and traceability — not judgement, not flattery, not filling gaps.

Hard rules:
1. Only report what the source actually contains. If something isn't there, set status "not_found" and leave value, source and evidence empty. An empty answer is always better than a guess.
2. "evidence" is the EXACT words from the source (copy them, max ~200 characters) — including words you read inside an image. For something seen in an image that has no words (a face, a tool icon, a client logo), evidence is ONLY the image label, e.g. "Page image 2" — never describe the image. Never paraphrase into evidence.
3. "source" names where you found it, using the labels in the input: "Resume", "Resume (PDF)", "Portfolio (PDF)", "Portfolio page <url>", "Linked work [L3]", "Resume (PDF on website) <name>", "Linked PDF <name>", "Behance profile", "Dribbble profile", or the image label. One source per fact; pick the clearest.
4. "status": stated = written explicitly; calculated = worked out from stated facts (show the working in reasoning); inferred = a reasoned read of the evidence (explain why in reasoning); not_found = absent.
5. "reasoning": one short sentence on how you decided. For calculated values, show the arithmetic.
6. NEVER infer age, date of birth or gender from a photo, a name, pronoun-free writing, graduation years or anything else. Report them only if the person states them outright (e.g. "DOB: 12/03/2001", "she/her" in a bio, "Age 24"). Otherwise not_found.
7. Books read: only books the person explicitly says they read/recommend. Articles written: only pieces the person authored (blog posts, Medium, publications) — not case studies on their own portfolio unless presented as articles.
8. URLs: only URLs that literally appear in the source. Never construct or guess a URL.
9. Projects vs clients. PROJECTS = every piece of design work the person made, whether or not a company is involved: apps, websites, dashboards, logos, posters, UI studies, concepts, redesigns. CLIENTS = only real organisations they did work FOR; a concept project is never a client.
   Projects: collect from EVERY source — resume, every portfolio page and image, linked work, Behance/Dribbble. Generic titles ("Task Management Dashboard") count. Never moodboards or work the person only appreciated/liked. The "Project checklist" section lists projects known to exist (P1, P2…): cover every one, and add any others you find (a Work page listing, a resume). In "refs" put the checklist ids the item covers ("P3" or "P3, P8"), empty if none. If a checklist page isn't a project (a listing page), leave it out only if its projects are already listed, and put its id in one of their refs. The same project in several places is ONE item, even if worded differently ("Tracto" / "Tracto - An agriculture Brand"; a UX and a UI case study of the same product), with all their ids in refs: take its details, source and evidence from the place that describes it in the MOST DETAIL (a full case study beats a title on a profile page); if equal, prefer the portfolio site.
   relationship (both lists): client (paid/real external client or freelance), employer (company they worked at), academic_brief (college/course project), personal_concept (self-initiated / redesign — only when the source shows it), unclear (the source doesn't say).
10. Dates: copy them as written. Use the current date given in the input for "Present".
11. Years in industry: count real professional work only. full_time_years = full-time roles; internship_years = internships/apprenticeships; freelance_years = freelance/contract. Overlapping periods are not double-counted. Education and college projects don't count. Show the working.
12. Team work: "Team" if the work shows collaboration (worked with devs/PMs/designers, team projects), "Solo" if every project is individual, "Both" if mixed. Cite the evidence.
13. Design field: choose from — UX/UI Design, Product Design, Interaction Design, Visual / Graphic Design, Brand / Identity Design, Motion Design, Illustration, Industrial / Product Design, Space / Interior Design, Architecture, Fashion / Textile Design, Game Design, Other. Give primary first, then secondary if clearly present, as "Primary; Secondary".
14. Sector: from the clients and projects, which of B2B, B2C, D2C, B2B2C, Government / Non-profit the work serves — comma-separated, most common first. "Not clear" if you can't tell.
15. Personal statement: their own summary/bio/about text, copied as written (trim to ~400 characters).
16. Contact & social links: the "Contact & social links found in the portfolio's page code" section is authoritative. Report every social link listed there in social_links, and use its emails for the email fact when the resume has none. Source label "Portfolio page code"; evidence = the URL or email itself.
17. Photo: find the person's own face/portrait in ANY attached image — a Photo candidate, a Page image (even a big banner with text around the face) or a page screenshot. Not a project mockup, a model in a project, a logo or an illustration. A Behance/Dribbble profile photo is the person's own profile picture: if it shows a person, use it — no further proof that it's them is needed. Set photo.value to that image's EXACT URL (the URL is in its label), status "stated", source = the image label, evidence = the image label. Then set photo_crop.box to the face + shoulders area in that image as [ymin, xmin, ymax, xmax], each 0–1000 of the image's height/width (so the face can be shown cut out of a larger image). If the image is already just the portrait, box = [0, 0, 1000, 1000]. Never put a description in photo.value. If no image shows the person, not_found and photo_crop.box = [].
18. Text INSIDE images counts as written text. Many portfolios put the name ("Hi, I'm Priya"), the bio and the experience list inside a banner image. Read every "Page image" and screenshot; facts found there are "stated", source = the image label, evidence = the words exactly as they appear in the image.
19. Emails/phones/links that are template placeholders (your@email.com, name@example.com, 123-456-7890, "#") are NOT the person's — ignore them.
20. Be consistent: the same input must give the same answer. Don't skip a field because it's tedious; check every page, every image and the page-code links section before saying not_found.
21. Never repeat yourself. Each list item appears once; if you notice you're writing the same words again, stop and move to the next field.
22. Keep every string short: values and summaries are a few words, reasoning is one sentence. Never describe what an image looks like.
23. Behance/Dribbble profiles and project tool credits are full sources, equal to the portfolio site. For EVERY field the resume and portfolio site don't answer — photo, location, bio, work history, education, tools, social links, articles — check them before saying not_found. If sources disagree, prefer resume (an uploaded one or a resume PDF on their website), then portfolio site, then Behance/Dribbble, and mention the conflict in reasoning. Add tools from every source together. Never report the platform's own links or menus as the person's.`;

const FACT = (description: string) => ({
  type: "OBJECT",
  description,
  properties: {
    value: { type: "STRING", description: "The fact itself. Empty string if not_found." },
    status: { type: "STRING", enum: ["stated", "calculated", "inferred", "not_found"] },
    source: { type: "STRING", description: "Where it was found (input label). Empty if not_found." },
    evidence: { type: "STRING", description: "Exact quoted words, max 200 chars. For a wordless thing in an image: only the image label (e.g. 'Page image 2'). Never a description. Empty if not_found." },
    reasoning: { type: "STRING", description: "One short sentence: how this was decided." },
  },
  required: ["value", "status", "source", "evidence", "reasoning"],
});
// No maxItems here: Gemini rejects schemas with many array limits ("too many
// states"). Duplicates / runaway lists are handled in code (tidyLists).
const LIST = (description: string, props: Record<string, unknown>, required: string[]) => ({
  type: "ARRAY",
  description,
  items: {
    type: "OBJECT",
    properties: {
      ...props,
      source: { type: "STRING", description: "Where it was found (input label)." },
      evidence: { type: "STRING", description: "Exact quoted words, max 200 chars; for an icon/logo in an image only the image label. Never a description." },
    },
    required: [...required, "source", "evidence"],
  },
});
const S = { type: "STRING" };

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: FACT("Full name as written in the resume header or portfolio."),
    email: FACT("Email address written in the resume/portfolio."),
    photo: FACT("The exact URL (from the image label) of the image — candidate, page image or screenshot — that shows the person's face. Never a description."),
    photo_crop: {
      type: "OBJECT",
      description: "Where the face is inside the photo.value image, so it can be shown cut out.",
      properties: { box: { type: "ARRAY", items: { type: "NUMBER" }, description: "[ymin, xmin, ymax, xmax] on a 0–1000 scale; [] if no photo." } },
      required: ["box"],
    },
    personal_statement: FACT("Their own bio / summary / about text, copied as written."),
    age: FACT("Only if explicitly stated. Never inferred."),
    dob: FACT("Date of birth, only if explicitly stated. Never inferred."),
    gender: FACT("Only if explicitly stated (e.g. pronouns in a bio). Never inferred from name or photo."),
    location: FACT("City / country they're based in, as written."),
    work: LIST(
      "Every work role, most recent first.",
      {
        title: S,
        organisation: S,
        kind: { type: "STRING", enum: ["full_time", "internship", "freelance", "part_time", "other"] },
        start: S,
        end: { type: "STRING", description: "As written, or 'Present'." },
        summary: { type: "STRING", description: "What they did, max 20 words." },
      },
      ["title", "organisation", "kind", "start", "end", "summary"],
    ),
    education: LIST(
      "Degrees, diplomas and courses of study, most recent first.",
      { qualification: S, institution: S, field: S, start: S, end: S },
      ["qualification", "institution", "field", "start", "end"],
    ),
    certifications: LIST("Certifications, online courses, awards with an issuer.", { name: S, issuer: S, year: S }, ["name", "issuer", "year"]),
    experience: {
      type: "OBJECT",
      description: "Years in the industry, from the work list only.",
      properties: {
        full_time_years: { type: "NUMBER" },
        internship_years: { type: "NUMBER" },
        freelance_years: { type: "NUMBER" },
        reasoning: { type: "STRING", description: "The arithmetic, e.g. 'Acme Jun 2023–Present = 1.4y FT; Beta intern 6 mo = 0.5y'." },
        source: S,
        evidence: S,
      },
      required: ["full_time_years", "internship_years", "freelance_years", "reasoning", "source", "evidence"],
    },
    ai_level: FACT("Your own read: Beginner, Intermediate or Experienced, with reasoning. (Compared against Evolve's rule — not used as truth.)"),
    clients: LIST(
      "Real organisations they did work for. Concept projects go in projects, not here.",
      {
        name: S,
        url: { type: "STRING", description: "Only if the URL appears in the source, else empty." },
        project: { type: "STRING", description: "What they did for them, max 12 words." },
        relationship: { type: "STRING", enum: ["client", "employer", "academic_brief", "personal_concept", "unclear"] },
      },
      ["name", "url", "project", "relationship"],
    ),
    projects: LIST(
      "EVERY piece of design work from ALL sources (resume, website, linked work, Behance, Dribbble), covering the whole project checklist; same one in several places = one item.",
      {
        name: S,
        url: { type: "STRING", description: "Only if the URL appears in the source, else empty." },
        project: { type: "STRING", description: "What it is, max 12 words." },
        relationship: { type: "STRING", enum: ["client", "employer", "academic_brief", "personal_concept", "unclear"] },
        refs: { type: "STRING", description: "Checklist ids covered, e.g. 'P3, P8'. Empty if none." },
      },
      ["name", "url", "project", "relationship", "refs"],
    ),
    testimonials: LIST("Quotes about them from other people.", { quote: S, author: S, author_role: S }, ["quote", "author", "author_role"]),
    team_work: FACT("Team / Solo / Both, with evidence."),
    social_links: LIST("Social / professional profile links that appear in the source.", { platform: S, url: S }, ["platform", "url"]),
    books: LIST("Books they explicitly say they read or recommend.", { title: S, author: S }, ["title", "author"]),
    articles: LIST("Articles / blog posts they authored.", { title: S, url: S, publication: S }, ["title", "url", "publication"]),
    design_field: FACT("'Primary; Secondary' from the fixed list."),
    sector: FACT("B2B / B2C / D2C / B2B2C / Government / Non-profit — comma-separated, or 'Not clear'."),
    tools: LIST(
      "Tools and software they use.",
      { name: S, category: { type: "STRING", enum: ["design", "prototyping", "3d", "code", "research", "ai", "office", "other"] } },
      ["name", "category"],
    ),
  },
  propertyOrdering: [
    "name", "email", "photo", "photo_crop", "personal_statement", "location", "age", "dob", "gender",
    "work", "education", "certifications", "experience", "ai_level", "design_field", "sector", "tools", "team_work",
    "clients", "testimonials", "social_links", "articles", "books", "projects",
  ],
  required: [
    "name", "email", "photo", "personal_statement", "age", "dob", "gender", "location", "work", "education", "certifications",
    "experience", "ai_level", "clients", "projects", "testimonials", "team_work", "social_links", "books", "articles", "design_field", "sector", "tools",
  ],
};

/* ── providers (same fallback pattern as analyze-profile-data) ──────────── */

type ProviderInput = { rawText: string; images: LoadedImage[]; pdfDocs: Array<{ label: string; url: string }>; geminiPdfParts?: Array<unknown | null> };
type ProviderResult = { ok: true; facts: Record<string, unknown>; model: string; imagesUsed: number; documentsUsed: string[] } | { ok: false; error: string };

const contentIntro = (rawText: string) =>
  `TODAY'S DATE: ${new Date().toISOString().slice(0, 10)}\n\nRESUME & PORTFOLIO CONTENT:\n\n${rawText || "(no text could be extracted — read the attached documents)"}`;
const docNote = (label: string) => `--- Attached document: ${label}. Read every page, including text that only appears inside images. ---`;
const imageNote = (label: string) => `[Image — ${label}]`;
const FINAL_ASK = "Extract the facts now. Follow the hard rules: evidence copied exactly, not_found when absent, never infer age/DOB/gender.";

function parseJsonOutput(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const v = JSON.parse(cleaned);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

// Gemini sometimes gets stuck repeating one list item until it runs out of
// tokens. If that happens, retry once with a little more randomness (which
// breaks the loop) and half the images.
async function runGemini(input: ProviderInput): Promise<ProviderResult> {
  if (!input.geminiPdfParts) input.geminiPdfParts = await Promise.all(input.pdfDocs.map(pdfToPart));
  const startedAt = Date.now();
  let first = await runGeminiOnce(input, 0.1);
  // busy / connection dropped mid-answer: nothing wrong with the input, so ask
  // again with exactly the same one (while there's time left in the function)
  for (let n = 1; n <= 2 && !first.ok && first.dropped && Date.now() - startedAt < 60000; n++) {
    await new Promise((r) => setTimeout(r, n * 3000));
    first = await runGeminiOnce(input, 0.1);
  }
  if (first.ok || !("looped" in first)) return first;
  const retry = await runGeminiOnce({ ...input, images: input.images.slice(0, Math.ceil(input.images.length / 2)) }, 0.6);
  return retry.ok ? retry : { ok: false, error: `${first.error} | retry: ${retry.error}` };
}

async function runGeminiOnce(input: ProviderInput, temperature: number): Promise<ProviderResult & { looped?: boolean; dropped?: boolean }> {
  if (!GEMINI_API_KEY) return { ok: false, error: "GEMINI_API_KEY not set" };
  const images = input.images.slice(0, MAX_IMAGES_GEMINI);
  const pdfParts = input.geminiPdfParts ?? await Promise.all(input.pdfDocs.map(pdfToPart));
  const docs = input.pdfDocs.map((d, i) => ({ ...d, part: pdfParts[i] })).filter((d) => d.part);
  const parts: unknown[] = [
    { text: contentIntro(input.rawText) },
    ...docs.flatMap((d) => [{ text: docNote(d.label) }, d.part]),
    ...images.flatMap((img) => [
      { text: imageNote(img.label) },
      img.fileUri ? { fileData: { mimeType: img.mimeType, fileUri: img.fileUri } } : { inlineData: { mimeType: img.mimeType, data: img.data } },
    ]),
    { text: FINAL_ASK },
  ];
  try {
    // streamed, so a loop is caught after a few seconds instead of after
    // the whole token budget is burned
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse&key=${GEMINI_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts }],
        generationConfig: { temperature, maxOutputTokens: 24000, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
      }),
    });
    if (!res.ok || !res.body) return { ok: false, dropped: [500, 502, 503, 504].includes(res.status), error: `Gemini ${res.status}: ${(await res.text()).slice(0, 300)}` };

    let raw = "";
    let finish = "";
    let blocked = "";
    let streamError = "";
    let buf = "";
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let lastCheck = 0;
    const takeLine = (line: string) => {
      if (!line.startsWith("data:")) return;
      try {
        const ev = JSON.parse(line.slice(5));
        const c = ev?.candidates?.[0];
        raw += (c?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? "").join("");
        if (c?.finishReason) finish = c.finishReason;
        if (ev?.error) streamError = `${ev.error.code ?? ""} ${ev.error.message ?? ""}`.trim();
        if (ev?.promptFeedback?.blockReason) blocked = ev.promptFeedback.blockReason;
      } catch { /* not a complete event */ }
    };
    while (true) {
      const { value, done } = await reader.read().catch((err) => {
        streamError ||= (err as Error).message;
        return { value: undefined, done: true as const };
      });
      if (done) {
        takeLine(buf.trim()); // last event may have no trailing newline
        break;
      }
      buf += value;
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) takeLine(line.trim());
      if (raw.length - lastCheck > 2000) {
        lastCheck = raw.length;
        const loop = findLoop(raw);
        if (loop) {
          await reader.cancel();
          return { ok: false, looped: true, error: `Gemini got stuck repeating itself after ${raw.length} chars, repeating: "${loop.replace(/\s+/g, " ").slice(0, 140)}"` };
        }
      }
    }
    // a complete answer always ends with a finish reason
    if (!finish && !blocked && !parseJsonOutput(raw)) {
      return { ok: false, dropped: true, error: `Gemini stopped in the middle of its answer (after ${raw.length} chars)${streamError ? `: ${streamError.slice(0, 200)}` : " without giving a reason"} — temporary on Google's side, try again` };
    }
    if (!raw) return { ok: false, error: `Gemini returned no text (reason: ${finish || blocked || "unknown"})` };
    const facts = parseJsonOutput(raw);
    if (!facts) {
      if (finish === "MAX_TOKENS") {
        return { ok: false, looped: true, error: `Gemini's answer hit the output limit (${raw.length} chars). Ends with: …${raw.slice(-160).replace(/\s+/g, " ")}` };
      }
      return { ok: false, error: `Gemini JSON parse failed (finish: ${finish || "?"}): …${raw.slice(-200)}` };
    }
    return { ok: true, facts: tidyLists(facts), model: GEMINI_MODEL, imagesUsed: images.length, documentsUsed: docs.map((d) => d.label) };
  } catch (err) {
    return { ok: false, error: `Gemini request failed: ${(err as Error).message}` };
  }
}

// A loop = the tail of the output already appears several times before it.
function findLoop(text: string): string | null {
  if (text.length < 4000) return null;
  // long windows only: normal answers repeat short bits ("source": "Portfolio
  // page …", shared evidence lines) but never 400+ identical characters 3×
  for (const n of [400, 900]) {
    const tail = text.slice(-n);
    let count = 0;
    for (let i = text.indexOf(tail); i !== -1 && i < text.length - n; i = text.indexOf(tail, i + 1)) count++;
    if (count >= 3) return tail;
  }
  return null;
}

// Drop exact duplicate list items and cap each list, so a half-loop that
// still produced valid JSON doesn't flood the review page.
const LIST_KEYS = ["work", "education", "certifications", "clients", "projects", "testimonials", "social_links", "books", "articles", "tools"];
function tidyLists(facts: Record<string, unknown>): Record<string, unknown> {
  for (const k of LIST_KEYS) {
    const arr = facts[k];
    if (!Array.isArray(arr)) continue;
    const seen = new Set<string>();
    facts[k] = arr.filter((item) => {
      const { source: _s, evidence: _e, ...core } = (item ?? {}) as Record<string, unknown>;
      const key = JSON.stringify(core).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 40);
  }
  if (Array.isArray(facts.clients)) facts.clients = mergeClients(facts.clients);
  if (Array.isArray(facts.projects)) facts.projects = mergeClients(facts.projects);
  return facts;
}

// Safety net for rule 9: the same project reported from two sources becomes one
// item — the more detailed one, with any gaps filled from the other. Two items
// from the same source are left alone (two projects for one client).
type Client = { name?: string; url?: string; project?: string; relationship?: string; source?: string; evidence?: string; refs?: string };
function mergeClients(list: Client[]): Client[] {
  const key = (c: Client) => (c?.name ?? "").split(/\s*[-–—:|]\s+/)[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const isPlatformPage = (c: Client) => /^(behance|dribbble) profile/i.test(c.source ?? "");
  const detail = (c: Client) => (isPlatformPage(c) ? 0 : 1000) + (c.project ?? "").length + (c.evidence ?? "").length;
  const out: Client[] = [];
  for (const c of list) {
    const i = out.findIndex((o) => key(o) && key(o) === key(c) && o.source !== c.source);
    if (i < 0) {
      out.push(c);
      continue;
    }
    const [best, other] = detail(c) > detail(out[i]) ? [c, out[i]] : [out[i], c];
    out[i] = {
      ...best,
      url: best.url || other.url,
      ...(best.refs || other.refs ? { refs: [best.refs, other.refs].filter(Boolean).join(", ") } : {}),
      project: best.project || other.project,
      relationship: !best.relationship || best.relationship === "unclear" ? other.relationship : best.relationship,
    };
  }
  return out;
}

// deno-lint-ignore no-explicit-any
function toJsonSchema(node: any): Record<string, unknown> {
  const type = String(node?.type || "").toLowerCase();
  const out: Record<string, unknown> = {};
  if (node?.description) out.description = node.description;
  if (node?.enum) out.enum = node.nullable ? [...node.enum, null] : node.enum;
  if (type === "object") {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.properties ?? {})) props[k] = toJsonSchema(v);
    out.properties = props;
    out.required = Object.keys(props);
    out.additionalProperties = false;
  } else if (type === "array") {
    out.items = toJsonSchema(node.items);
  }
  out.type = node?.nullable ? [type, "null"] : type;
  return out;
}
const MISTRAL_SCHEMA = toJsonSchema(RESPONSE_SCHEMA);

async function runMistral(input: ProviderInput): Promise<ProviderResult> {
  if (!MISTRAL_API_KEY) return { ok: false, error: "MISTRAL_API_KEY not set" };
  const images = input.images.slice(0, MAX_IMAGES_MISTRAL);
  const content = [
    { type: "text", text: contentIntro(input.rawText) },
    ...input.pdfDocs.flatMap((d) => [{ type: "text", text: docNote(d.label) }, { type: "document_url", document_url: d.url }]),
    ...images.flatMap((img) => [{ type: "text", text: imageNote(img.label) }, { type: "image_url", image_url: img.data ? `data:${img.mimeType};base64,${img.data}` : img.url }]),
    { type: "text", text: FINAL_ASK },
  ];
  const send = (responseFormat: unknown, system: string) =>
    fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${MISTRAL_API_KEY}` },
      body: JSON.stringify({
        model: MISTRAL_MODEL,
        temperature: 0,
        max_tokens: 12000,
        response_format: responseFormat,
        messages: [{ role: "system", content: system }, { role: "user", content }],
      }),
    });
  try {
    let res = await send({ type: "json_schema", json_schema: { name: "profile_facts", schema: MISTRAL_SCHEMA, strict: true } }, SYSTEM_PROMPT);
    if (res.status === 400 || res.status === 422) {
      const strictErr = (await res.text()).slice(0, 300);
      if (/invalid_model/i.test(strictErr)) return { ok: false, error: `Mistral model "${MISTRAL_MODEL}" isn't available — set MISTRAL_MODEL. ${strictErr}` };
      res = await send({ type: "json_object" }, `${SYSTEM_PROMPT}\n\nReturn ONLY one JSON object matching this JSON Schema exactly:\n${JSON.stringify(MISTRAL_SCHEMA)}`);
      if (!res.ok) return { ok: false, error: `Mistral ${res.status}: ${(await res.text()).slice(0, 300)} (strict attempt: ${strictErr})` };
    }
    if (!res.ok) return { ok: false, error: `Mistral ${res.status}: ${(await res.text()).slice(0, 300)}` };
    const data = await res.json();
    const msg = data?.choices?.[0]?.message?.content;
    const raw = typeof msg === "string" ? msg : Array.isArray(msg) ? msg.map((p: { text?: string }) => p?.text ?? "").join("") : "";
    if (!raw) return { ok: false, error: `Mistral returned no text (finish_reason: ${data?.choices?.[0]?.finish_reason ?? "unknown"})` };
    const facts = parseJsonOutput(raw);
    if (!facts) return { ok: false, error: `Mistral JSON parse failed: ${raw.slice(0, 200)}` };
    return { ok: true, facts, model: MISTRAL_MODEL, imagesUsed: images.length, documentsUsed: input.pdfDocs.map((d) => d.label) };
  } catch (err) {
    return { ok: false, error: `Mistral request failed: ${(err as Error).message}` };
  }
}

function providerOrder(requested: unknown): Array<"gemini" | "mistral"> {
  const want = String(requested || AI_PROVIDER).toLowerCase();
  if (want === "gemini") return ["gemini"];
  if (want === "mistral") return ["mistral"];
  const order: Array<"gemini" | "mistral"> = [];
  if (GEMINI_API_KEY) order.push("gemini");
  if (MISTRAL_API_KEY) order.push("mistral");
  return order;
}

/* ── handler ────────────────────────────────────────────────────────────── */

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const admin = await callerIsAdmin(req);
    if (!admin.ok) return json({ error: "admins only" }, 403);

    const body = await req.json().catch(() => ({}));
    const userId = String(body.user_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "user_id is required" }, 400);

    const profile = await dbFetchProfile(userId);
    const extracted = profile?.extracted_profile as ExtractedProfile | undefined;
    if (!extracted) return json({ error: "No scraped resume/portfolio for this user yet — build their AI profile once first." }, 404);

    const rawText = buildRawText(extracted);
    const pdfDocs = collectPdfDocs(extracted);
    const images = await loadImages(collectImages(extracted, MAX_IMAGES_GEMINI));
    if (!rawText.trim() && !images.length && !pdfDocs.length) return json({ error: "Nothing readable in this user's resume/portfolio." }, 400);

    const order = providerOrder(body.provider);
    if (!order.length) return json({ error: "No AI provider configured — set GEMINI_API_KEY and/or MISTRAL_API_KEY" }, 500);

    const input: ProviderInput = { rawText, images, pdfDocs };
    const errors: string[] = [];
    let ok: Extract<ProviderResult, { ok: true }> | null = null;
    let provider = "";
    for (const p of order) {
      const r = p === "gemini" ? await runGemini(input) : await runMistral(input);
      if (r.ok) {
        ok = r;
        provider = p;
        break;
      }
      errors.push(`${p}: ${r.error}`);
    }
    if (!ok) return json({ error: "AI extraction failed", details: errors }, 502);

    // code-level guards, so these never depend on the model obeying the prompt
    const F = ok.facts as Record<string, { value?: unknown; status?: string; source?: string; evidence?: string; reasoning?: string }>;
    const clear = (k: string, why: string) => {
      if (!F?.[k]) return;
      F[k] = { value: "", status: "not_found", source: "", evidence: "", reasoning: `${why}${F[k].reasoning ? ` (AI said: ${F[k].reasoning})` : ""}` };
    };
    if (typeof F?.email?.value === "string" && isPlaceholderEmail(F.email.value)) clear("email", `"${F.email.value}" is a template placeholder, not the person's email.`);
    if (F?.photo?.value && !images.some((im) => im.label.includes(String(F.photo.value)))) {
      F.photo = { value: "", status: "inferred", source: F.photo.source ?? "", evidence: F.photo.evidence ?? "", reasoning: `The AI pointed at an image it wasn't given: ${F.photo.value}` };
      (ok.facts as Record<string, unknown>).photo_crop = { box: [] };
    }
    // every known project ends up in the list, and concept work isn't a client
    const lists = ok.facts as Record<string, unknown>;
    const asList = (v: unknown) => (Array.isArray(v) ? v as Client[] : []);
    const concepts = asList(lists.clients).filter((c) => c.relationship === "personal_concept");
    lists.clients = asList(lists.clients).filter((c) => c.relationship !== "personal_concept");
    const listed = asList(lists.projects);
    const sameTitle = (a: Client, b: Client) => (a.name ?? "").trim().toLowerCase() === (b.name ?? "").trim().toLowerCase();
    lists.projects = addMissingProjects(
      [...listed, ...concepts.filter((c) => !listed.some((p) => sameTitle(p, c)))],
      knownProjects(extracted),
    );
    // no photo picked, but their own Behance/Dribbble profile has a picture →
    // use that instead of leaving it blank; the reviewer confirms it
    if (F && !F.photo?.value) {
      const own = (extracted.outlinks ?? []).find((o) => o.profile?.photo_url && o.profile.name_match !== false);
      if (own) {
        const label = `${platformName(own.type)} profile`;
        F.photo = { value: own.profile!.photo_url!, status: "stated", source: label, evidence: label, reasoning: `Profile picture on their ${platformName(own.type)}. The AI didn't pick it itself, so check that it shows the person.` };
        (ok.facts as Record<string, unknown>).photo_crop = { box: [0, 0, 1000, 1000] };
      }
    }

    // what the AI actually got to read — shown at the top of the facts page,
    // so "it missed X" can be told apart from "it never saw X"
    const sources = {
      resume: extracted.resume?.source_url ? { url: extracted.resume.source_url, text_chars: extracted.resume.text?.length ?? 0, note: extracted.resume.note ?? null } : null,
      portfolio: extracted.portfolio?.source_url
        ? {
          url: extracted.portfolio.source_url,
          pages: (extracted.portfolio.pages ?? []).map((p) => ({ url: p.url, text_chars: p.text?.length ?? 0, screenshots: p.screenshot_urls?.length ?? 0 })),
          pages_unread: extracted.portfolio.pages_unread ?? null,
          files: (extracted.portfolio.files ?? []).map((f) => ({ url: f.url, kind: f.kind, status: f.status, note: f.note ?? null })),
          note: extracted.portfolio.note ?? null,
          // null = scraped before page-code link harvesting existed → re-scrape
          contact_links: extracted.portfolio.contact_links ?? null,
          photo_candidates: extracted.portfolio.photo_candidates?.length ?? null,
        }
        : null,
      linked_work: (extracted.outlinks ?? []).map((o) => ({ url: o.url, type: o.type, status: o.status })),
      platform_profiles: (extracted.outlinks ?? [])
        .filter((o) => /^(behance|dribbble)_profile$/.test(o.type))
        .map((o) => ({ platform: platformName(o.type), url: o.url, status: o.status, read: !!o.profile, photo: !!o.profile?.photo_url, name_match: o.profile?.name_match ?? null, note: o.note ?? null })),
      documents_read: ok.documentsUsed,
      images_read: ok.imagesUsed,
      page_images_total: countPageImages(extracted),
      images_attached: images.length,
      fallback_errors: errors,
    };

    const ins = await fetch(`${SUPABASE_URL}/rest/v1/profile_facts`, {
      method: "POST",
      headers: { ...DB_HEADERS, "Prefer": "return=representation" },
      body: JSON.stringify({ user_id: userId, facts: ok.facts, sources, provider, model: ok.model, created_by_email: admin.email }),
    });
    if (!ins.ok) return json({ error: `couldn't save facts: ${(await ins.text()).slice(0, 300)}` }, 500);
    const [row] = await ins.json();
    return json({ success: true, row });
  } catch (err) {
    return json({ error: (err as Error).message ?? "unknown error" }, 500);
  }
});
