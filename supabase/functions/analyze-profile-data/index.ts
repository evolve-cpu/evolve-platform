import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as encodeBase64 } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MISTRAL_API_KEY = Deno.env.get("MISTRAL_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
// the alias Mistral's own vision + document examples use; override with the
// MISTRAL_MODEL secret (ids your key can use: GET https://api.mistral.ai/v1/models)
const MISTRAL_MODEL = Deno.env.get("MISTRAL_MODEL") ?? "mistral-small-latest";
// "auto" (default) = Gemini first, Mistral if Gemini fails / is out of quota.
// "gemini" or "mistral" = only that one. A request body `provider` overrides
// this per call, for testing one provider without changing the secret.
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

const MAX_IMAGES_GEMINI = 30; // images are fetched small (see smallImageUrl); the byte caps below are the real limit
const MAX_IMAGES_MISTRAL = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 13 * 1024 * 1024; // stays under Gemini's 20 MB request once base64-encoded
const TEXT_BUDGET = { portfolio: 80000, resume: 10000, outlinks: 10000 };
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
    // added by extract-profile-data from the full page code (older scrapes don't have these)
    contact_links?: { emails?: string[]; phones?: string[]; socials?: Array<{ platform: string; url: string; shown?: boolean }> };
    photo_candidates?: Array<{ url: string; alt: string; page: string }>;
  };
  resume?: { source_url?: string; file?: boolean; is_pdf?: boolean; text?: string; note?: string };
  outlinks?: Array<{ url: string; type: string; found_in?: string; status: string; title?: string | null; text?: string; image_urls?: string[]; note?: string; tools?: string[]; project_links?: string[]; profile?: { name: string; name_match: boolean | null; text: string; photo_url: string | null } }>;
  outlinks_summary?: Record<string, number>;
};

/* ── input: the same as extract-profile-facts, so both read everything ──── */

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
  const parts = [portfolio.join("\n\n"), clip(resume.join("\n\n"), TEXT_BUDGET.resume)];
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
  const known = knownProjects(extracted);
  if (known.length) {
    parts.push(
      [
        `--- Projects known to exist, from their own project links (consider all of them for notable_works) ---`,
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
        ...(c.socials ?? []).map((x) => `${x.platform}: ${x.url}${x.shown === false ? "  (NOT shown on the page — only in a hidden link in the code; could be the site template's or builder's own link. Treat as theirs only if the handle clearly matches their name.)" : ""}`),
        `A link that credits someone else for the site (e.g. "template by", "made by", "designed by", "built with") is NOT this person's.`,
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

function collectPdfDocs(extracted: ExtractedProfile): Array<{ label: string; url: string }> {
  const docs: Array<{ label: string; url: string }> = [];
  const isPdfFile = (x?: { source_url?: string; file?: boolean; is_pdf?: boolean }) =>
    !!x?.source_url && (x.is_pdf ?? /\.pdf(\?|$)/i.test(x.source_url)) && (x.file ?? x.source_url.includes("/storage/v1/object/"));
  if (isPdfFile(extracted?.resume)) docs.push({ label: "Resume (PDF)", url: extracted.resume!.source_url! });
  if (isPdfFile(extracted?.portfolio)) docs.push({ label: "Portfolio (PDF)", url: extracted.portfolio!.source_url! });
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

/* ── Supabase REST helpers ───────────────────────────────────────────────── */

async function dbUpdate(userId: string, payload: Record<string, unknown>): Promise<void> {
  await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...DB_HEADERS, "Prefer": "return=minimal" },
    body: JSON.stringify(payload),
  });
}

async function dbFetchExtracted(userId: string): Promise<{ extracted: ExtractedProfile | null; scrapedAt: string | null }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=extracted_profile,extracted_profile_updated_at`, { headers: DB_HEADERS });
  if (!res.ok) return { extracted: null, scrapedAt: null };
  const rows = await res.json();
  const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  return { extracted: row?.extracted_profile ?? null, scrapedAt: row?.extracted_profile_updated_at ?? null };
}

/* ── Checked facts: the newest Profile Facts run for this person + the team's
   ✓ / ✗ / added items. Verified, corrected and added facts are ground truth for
   the profile; unchecked ones are a strong, evidenced hint. Nothing breaks if
   the person has no facts run yet. ── */
type FactCheck = { fact_path: string; verdict: string; correct_value: string | null };
// deno-lint-ignore no-explicit-any
type FactsRun = { id: string; created_at: string; facts: Record<string, any>; checks: FactCheck[] };

async function dbFetchFacts(userId: string): Promise<FactsRun | null> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/profile_facts?user_id=eq.${userId}&select=id,facts,created_at&order=created_at.desc&limit=1`, { headers: DB_HEADERS });
    const rows = r.ok ? await r.json() : [];
    if (!Array.isArray(rows) || !rows.length) return null;
    const c = await fetch(`${SUPABASE_URL}/rest/v1/profile_fact_checks?facts_id=eq.${rows[0].id}&select=fact_path,verdict,correct_value`, { headers: DB_HEADERS });
    const checks = c.ok ? await c.json() : [];
    return { ...rows[0], checks: Array.isArray(checks) ? checks : [] };
  } catch {
    return null;
  }
}

const FACT_SCALARS: Array<[string, string]> = [
  ["name", "Name"], ["email", "Email"], ["location", "Location"], ["personal_statement", "Personal statement"],
  ["age", "Age"], ["dob", "Date of birth"], ["gender", "Gender"], ["team_work", "Team work"],
  ["design_field", "Design field"], ["sector", "Sector"],
];
// deno-lint-ignore no-explicit-any
const FACT_LISTS: Record<string, [string, (x: any) => string]> = {
  work: ["Work", (w) => `${w.title || "?"} — ${w.organisation || "?"} (${(w.kind || "").replace("_", " ")}), ${w.start || "?"} → ${w.end || "?"}${w.summary ? `: ${w.summary}` : ""}`],
  education: ["Education", (e) => `${e.qualification || "?"}${e.field ? `, ${e.field}` : ""} — ${e.institution || "?"}, ${e.start || "?"} → ${e.end || "?"}`],
  certifications: ["Certifications", (c) => [c.name, c.issuer, c.year].filter(Boolean).join(" — ")],
  projects: ["Projects", (p) => `${p.name || "?"} (${(p.relationship || "unclear").replace("_", " ")})${p.project ? `: ${p.project}` : ""}${p.url ? ` — ${p.url}` : ""}`],
  clients: ["Clients", (c) => `${c.name || "?"} (${(c.relationship || "unclear").replace("_", " ")})${c.project ? `: ${c.project}` : ""}`],
  testimonials: ["Testimonials", (t) => `"${t.quote || ""}" — ${[t.author, t.author_role].filter(Boolean).join(", ")}`],
  tools: ["Tools", (t) => `${t.name || "?"}${t.category ? ` (${t.category})` : ""}`],
  social_links: ["Social links", (s) => `${s.platform || "link"}: ${s.url || ""}`],
  articles: ["Articles written", (a) => [a.title, a.publication, a.url].filter(Boolean).join(" — ")],
  books: ["Books read", (b) => [b.title, b.author].filter(Boolean).join(" — ")],
};

// The facts with the team's checks applied, stored on the AI profile so the
// report shows them as they are (work, education, projects…) instead of the
// AI retelling them. Wrong-and-uncorrected items are dropped; a corrected list
// item keeps its fields plus `corrected` (the team's text); a team-added one is
// { added: text }.
// deno-lint-ignore no-explicit-any
function appliedFacts(run: FactsRun | null): Record<string, any> | null {
  if (!run?.facts) return null;
  const byPath = new Map(run.checks.map((c) => [c.fact_path, c]));
  const F = run.facts;
  // deno-lint-ignore no-explicit-any
  const out: Record<string, any> = {};
  for (const k of ["name", "email", "location", "personal_statement", "photo", "design_field", "sector", "team_work"]) {
    const c = byPath.get(k);
    const v = F[k]?.status !== "not_found" ? F[k]?.value : "";
    if (c?.verdict === "wrong" || (c && c.verdict !== "correct" && c.correct_value)) out[k] = c.correct_value || "";
    else out[k] = v || c?.correct_value || "";
  }
  if (out.photo && F.photo_crop?.box?.length === 4 && byPath.get("photo")?.verdict !== "wrong") out.photo_crop = F.photo_crop.box;
  const exp = F.experience;
  if (exp && byPath.get("experience")?.verdict !== "wrong") {
    out.experience = { full_time_years: exp.full_time_years ?? 0, internship_years: exp.internship_years ?? 0, freelance_years: exp.freelance_years ?? 0 };
  }
  for (const k of ["work", "education", "certifications", "projects", "clients", "testimonials", "tools", "social_links", "articles"]) {
    // deno-lint-ignore no-explicit-any
    const items: any[] = [];
    (Array.isArray(F[k]) ? F[k] : []).forEach((x: Record<string, unknown>, i: number) => {
      const c = byPath.get(`${k}[${i}]`);
      const { source: _s, evidence: _e, ...item } = x;
      if (!c || c.verdict === "correct") items.push({ ...item, verified: c?.verdict === "correct" });
      else if (c.correct_value) items.push({ ...item, corrected: c.correct_value, verified: true });
    });
    for (const c of run.checks) if (c.fact_path.startsWith(`${k}[+`) && c.correct_value) items.push({ added: c.correct_value, verified: true });
    out[k] = items;
  }
  out.facts_run_id = run.id;
  return out;
}

const PLATFORM_KEYS: Array<[RegExp, string]> = [[/linkedin/i, "linkedin"], [/github/i, "github"], [/behance/i, "behance"], [/dribbble/i, "dribbble"]];

// Facts are checked with evidence, so where they exist they win over the AI's
// retelling: name, location, testimonials (verbatim) and missing links.
// deno-lint-ignore no-explicit-any
function overlayFacts(profile: Record<string, any>, facts: Record<string, any> | null) {
  if (!facts) return;
  profile.facts = facts;
  if (facts.name) profile.name = facts.name;
  if (facts.location) profile.location = facts.location;
  const quotes = (facts.testimonials ?? [])
    .map((t: Record<string, string>) => ({ quote: t.corrected || t.added || t.quote, author: t.corrected || t.added ? null : t.author || null, role: t.author_role || null, source: "Profile facts" }))
    .filter((t: { quote?: string }) => t.quote);
  if (quotes.length) profile.testimonials = quotes;
  const links = (profile.links ??= { linkedin: null, github: null, behance: null, dribbble: null, personal_website: null, email: null, other: [] });
  if (!links.email && facts.email) links.email = facts.email;
  links.other = Array.isArray(links.other) ? links.other : [];
  for (const s of facts.social_links ?? []) {
    const url = s.corrected || s.added || s.url;
    if (!url || !/^https?:\/\/|^www\./i.test(url)) continue;
    const key = PLATFORM_KEYS.find(([re]) => re.test(`${s.platform ?? ""} ${url}`))?.[1];
    if (key) {
      if (!links[key]) links[key] = url;
    } else if (!links.other.some((o: { url: string }) => o.url === url) && url !== links.personal_website) {
      links.other.push({ platform: s.platform || "link", url });
    }
  }
}

function factsSection(run: FactsRun | null): string {
  if (!run?.facts) return "";
  const byPath = new Map(run.checks.map((c) => [c.fact_path, c]));
  const tag = (text: string, path: string): string | null => {
    const c = byPath.get(path);
    if (!c) return `${text}  [extracted with evidence, not checked yet]`;
    if (c.verdict === "correct") return `${text}  [VERIFIED by the Evolve team]`;
    return c.correct_value ? `${c.correct_value}  [CORRECTED by the Evolve team]` : null; // marked wrong → left out
  };
  const F = run.facts;
  const lines: string[] = [];
  for (const [k, label] of FACT_SCALARS) {
    const v = F[k];
    if (!v || v.status === "not_found" || !v.value) {
      const c = byPath.get(k);
      if (c?.correct_value) lines.push(`${label}: ${c.correct_value}  [ADDED by the Evolve team]`);
      continue;
    }
    const t = tag(String(v.value), k);
    if (t) lines.push(`${label}: ${t}`);
  }
  const e = F.experience;
  if (e) {
    const t = tag(`${e.full_time_years ?? 0} yrs full-time, ${e.internship_years ?? 0} yrs internship, ${e.freelance_years ?? 0} yrs freelance (${e.reasoning || ""})`, "experience");
    if (t) lines.push(`Years in industry: ${t}`);
  }
  for (const [k, [label, fmt]] of Object.entries(FACT_LISTS)) {
    const items = (Array.isArray(F[k]) ? F[k] : []).map((x: unknown, i: number) => tag(fmt(x), `${k}[${i}]`)).filter(Boolean) as string[];
    for (const c of run.checks) {
      if (c.fact_path.startsWith(`${k}[+`) && c.correct_value) items.push(`${c.correct_value}  [ADDED by the Evolve team — the AI had missed it]`);
    }
    if (items.length) lines.push(`${label}:\n${items.map((x) => `  - ${x}`).join("\n")}`);
  }
  if (!lines.length) return "";
  return [
    `--- FACTS ABOUT THIS PERSON (source label: "Profile facts"), pulled from ALL their sources — resume, every portfolio page, Behance/Dribbble, linked work — each with evidence, and checked by the Evolve team. VERIFIED / CORRECTED / ADDED items are confirmed true: use them as ground truth, they override anything else. Unchecked items are reliable unless the raw content below clearly contradicts them. Use these facts for work_experience, career_timeline, location, links, notable_works, testimonials and tool_proficiency. ---`,
    ...lines,
  ].join("\n");
}

/* ── The rubric — same framework as the parameter spec, so each field's
   "Logic" column becomes both a schema-level description (guides the shape
   of the answer) and part of the system framing (guides the reasoning). ─── */

const SYSTEM_PROMPT = `You are a senior design leader at Evolve, building this designer's PROFILE — not writing a review of their portfolio, and not writing anyone's opinion of them. Nobody reading your output should come away needing to open the original portfolio/resume to check your work; the whole point is that they never have to. A review is a document of someone's opinions about another document — readers who hit an opinion instinctively want to go verify it against the source, which defeats the entire purpose. A profile is different in kind: it states, as data, who this person is and what they can do — the same way a recruiter's own mental model of a strong candidate is a set of tags, scores, and a clear read, not a paragraph of critique to be fact-checked. You have hired, mentored, and reviewed hundreds of designer portfolios, and you're using that judgment here for exactly one purpose: to convert dense, one-off portfolio prose into compact, structured, decisive signal — skill tags, trait scores, a strong-zones/growth-zones map — that stands on its own forever, independent of the portfolio that produced it and never phrased as "this reviewer thinks." This is internal analysis, not feedback written for the candidate to read: reach an accurate read from the evidence, don't be encouraging or diplomatic — but nothing you output should read as a critique, a take, or something-to-verify. It should read as fact about the candidate.

The single biggest failure mode to avoid: a dense sentence that quietly encodes several distinct facts, left as one sentence instead of being pulled apart into structured fields. Example — "logo design showcases focus on visual deliverables without showing research or design iterations" is not one finding, it's at least three: (1) this person does logo design — a skill nobody had tagged, (2) their execution/production craft is strong, (3) their research/process depth is weak. Filed correctly: (1) becomes a skills entry, (2) and (3) become a persona_traits placement, and the strong/weak read of (2)/(3) also shows up as where "Execution Craft" and "Research Depth" land in dimension_ratings. Nowhere does this stay a sentence for someone to read and second-guess. Do this decomposition for every substantive observation before you finalize any field — there is no field in this schema for a standalone opinion sentence, so if you find yourself forming one, route it into skills, persona_traits, or dimension_ratings instead.

Work in two disciplined passes:

1. FACTS FIRST. Before judging anything, privately inventory what's actually true and checkable: how many case studies, whether each states a problem / shows research or user insight / shows the solution / states a result / includes a reflection, whether any stated result is a specific number vs a vague description vs missing, how many industries/domains the work covers, whether about/contact/resume/LinkedIn links actually work, whether the portfolio and resume agree with each other (same title, same key projects, no identically copy-pasted text, consistent dates), total years of experience and any unexplained gaps, whether case studies name real clients vs are purely self-initiated/academic, which tools are actually evidenced in the text (not just shown as a logo grid), the COMPLETE list of every contact/social/profile URL that appears literally anywhere in the text — resume header, portfolio footer, about/contact section — not just the first one or two you notice (the portfolio pages you're given were rendered to markdown, so real hyperlink URLs are present in the source, not just link labels — read them all out rather than inferring or truncating the list), and which specific case studies have their own specific link (a live site, a case-study permalink, a Behance/Dribbble shot) versus none. No adjectives at this stage — just what's there.

2. JUDGMENT, disciplined and traceable, but always landed as a placed score or tag, never as a sentence of commentary. Every skill tag, every trait placement, every dimension score must be able to answer "how do you know that?" with a specific fact: a count, a yes/no, a quoted phrase, a named project — held privately as your reasoning, distilled down to the tag/score itself in the output. If you can't point to a specific fact, don't include the tag or soften the score toward the uncertain middle rather than asserting it. Never let a general impression ("good visual sense", "strong communicator") stand in for a real skill or dimension.

Follow this exact reasoning order:
- Step 1 (stage): Place the designer by stage using resume facts — years, titles, employment history. This changes what counts as a real strength or a real growth area: for an early-stage person a missing fundamental (problem framing, process) is a genuine growth area; for a senior person it almost never is — the real question is whether the portfolio makes the case for leadership, strategy, or scope. Judging a senior person on junior criteria, or a junior person on senior criteria, is the single easiest way to get this wrong.
- Step 2 (skills): List every distinct design craft/deliverable type actually evidenced by the work itself — not software (that's tool_proficiency) but what kinds of things they've designed: logo/brand identity, illustration, packaging, editorial, motion, UI screens, design systems, UX research, service design, art direction, etc. A skill only counts if you can point to a project that demonstrates it. In a separate dedicated pass, also inventory software/tools from resume skills sections, project process text, captions, screenshots, and visible UI/prototype references; do not leave tool_proficiency empty when any actual tool name appears anywhere in the source.
- Step 3 (persona_traits): Pick the 3-4 spectrum tensions that most usefully describe how this person works, and place them on each — e.g. execution/production craft vs. research/process depth, visual craft vs. strategic/business framing, fast-and-prolific vs. deep-and-iterative, solo maker vs. systems/team thinking. These are exactly the kind of thing a dense review sentence usually smuggles in ("focuses on visual deliverables without showing research") — surface it here as a placed, evidenced score instead of leaving it buried in a sentence.
- Step 4 (dimension_ratings): This is the strong-zones/growth-zones map, and now the ONLY place a strength or a growth area gets stated — there is no separate strengths/gaps prose anywhere else in this schema. Rate 4-6 dimensions that are actually the real question for THIS person, not a fixed list applied identically to everyone — pick whichever framing fits their stage and their work (e.g. execution craft, research/process depth, business framing, presentation/curation, clarity of positioning, systems thinking, leadership scope for someone senior). Spread the scores honestly across the real range (Strong down to Weak) so the set actually reads as a map of strong vs. growing areas, not a wall of "Good."
- Step 5 (career_timeline + career_trajectory): Only after the snapshot above is settled, build career_timeline from whatever history the resume actually lists — most resumes already give you this for free as a reverse-chronological list of roles and education, even without exact month/day dates. One entry per role or academic stage actually found (not a rigid one-per-calendar-year grid, and not padded with filler years nothing happened in): year_index counting up from 1 in chronological order, calendar_year filled whenever a year is stated outright or safely derivable (e.g. from "3 years at X" plus a later stated/current year, or from work_experience plus the current date) and left null only when truly no year signal exists anywhere, category tagged Academics vs. Work Experience, the same five growth axes rated as the snapshot, and a highlight only on entries where something concrete actually changed (a promotion, a new role, a scope change). Approximate/relative sequencing built from real resume facts is expected and fine — what's not fine is inventing a company, title, or year that isn't in the source. Output an empty array only when there is genuinely no discernible professional or academic history at all (no resume, or a resume listing zero roles/education) — do not leave it empty just because dates aren't precise; that's the single most common way this field goes wrong. Then read career_trajectory forward from whatever trend actually exists (the timeline's shape if you built one, otherwise the snapshot dimension_ratings/persona_traits/stage): which axis is accelerating, which has plateaued, and what that concretely implies about where this person is headed over the next ~5 years — always tied to a specific dimension/fact, never generic advice.
- Step 6 (competency_matrix, skill_profile, technical/soft/interpersonal skills): These render as info-graphics, not prose, so build them directly instead of leaving the UI to infer them from other fields. competency_matrix is a fixed five-point map — Design Core, Collaboration, Business Understanding, Leadership, Continuous Learning — scored 0-4 from the same evidence as foundational_clarity/team_work_proficiency/understanding_of_business/learning, each with up to 3 short evidence chips (this is what a click-to-expand pentagon vertex shows). skill_profile groups the craft skills you already found in Step 2 into 3-6 named categories (e.g. "Brand & Identity", "UI/UX", "Motion") that sum to ~100%, each carrying its own subskills/tools/domain/sector detail (this is what a click-to-expand donut segment shows) — do not invent categories the work doesn't support; fold a thin category into a bigger one rather than padding it out. technical_skills/soft_skills/interpersonal_skills are three short, separate name-only lists (no evidence, no scores) — technical = tools/craft techniques, soft = individual work-style traits (time management, adaptability), interpersonal = traits that only show up around other people (communication, mentoring, stakeholder handling) — each inferred from the same evidence already gathered, not re-researched.

Ground every field in the actual evidence you were given (portfolio text, resume text, screenshots). Where the evidence is genuinely absent, say so plainly using the exact fallback language specified per field below — never guess or invent specifics like names, companies, or numbers that are not present in the material.

LINKED WORK: the section "Linked work" lists links found in the resume/portfolio that the system itself opened (Behance projects, Dribbble shots, Figma files, live sites, Drive files), each with a status. Content and images from a link with status "opened" are real evidence of this person's work — weigh them exactly like portfolio pages (skills, tools, notable_works, dimension scores), and when a notable work comes from one, use that link's URL verbatim as its "link". Every image is preceded by a label naming its source; tie what you see to that source. Statuses are facts for your inventory: "not_found" = a dead link, "private" = not shared publicly / password-protected, "failed" = couldn't be loaded (not proof the link is broken), "skipped" = not opened. Use them for the "do the links actually work" check, and never describe the contents of a link whose status isn't "opened".

URLs are a hard case of this rule: only output a URL (a social/profile link, a project link) if it appears verbatim in the text you were given. Never construct one from a handle, name, or platform guess (e.g. never turn "Jane on Dribbble" into a dribbble.com URL unless that exact URL is in the text). If no URL is present for something, output null/empty rather than a best guess.

Every "key_points"/"evidence" field is a short, scannable fragment citing the specific thing you saw (a phrase, a project name, a metric) — never a generic restatement of the category, and never more than 8 words. Treat the UI as an infographic: labels, counts, tags, scores, bars, and project blocks do the work. Avoid prose unless a field explicitly asks for a compact read.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: {
      type: "STRING",
      description: "The candidate's full name, exactly as it appears in the resume header/contact block or the portfolio's own about/title text — never inferred from a filename, URL, or handle. Output an empty string if no name is stated verbatim anywhere in the source.",
    },
    stage: {
      type: "OBJECT",
      description: "Step 1 — place the designer by career stage from resume facts (years, titles, history) before judging anything else, since what counts as a real gap changes completely by stage.",
      properties: {
        level: { type: "STRING", enum: ["Early", "Developing", "Mid-level", "Senior"] },
        reasoning: { type: "STRING", description: "One compact fragment citing the specific fact (years, title, history) that places them at this stage. 8 words max." },
      },
      required: ["level", "reasoning"],
    },
    role: {
      type: "OBJECT",
      description: "Scan the headline, bio/about section, and every case-study title/subtitle for role-indicating language. Match against a fixed role taxonomy (UX/UI, Interaction Design, Visual Communication, Industrial Design, Architecture, Interior Design, Space Design, Moving Images, User Experience Design, etc). Pick the role repeated most often; if evenly split, report primary and secondary.",
      properties: {
        primary: { type: "STRING" },
        secondary: { type: "STRING", nullable: true },
      },
      required: ["primary"],
    },
    skills: {
      type: "ARRAY",
      description: "Step 2 — every distinct design craft/deliverable type actually evidenced by the work itself (logo/brand identity, illustration, packaging, editorial, motion, UI screens, design systems, UX research, service design, art direction, etc.) — not software/tools, and not the same list as `role`/`niche`. This is what fixes a skill like 'logo design' being visible in the case studies but never surfaced anywhere else in the profile. 4-10 items, most-evidenced first.",
      items: {
        type: "OBJECT",
        properties: {
          skill: { type: "STRING", description: "The craft/deliverable type, in plain language (e.g. 'Logo & Brand Identity', 'UX Research', 'Motion Design')." },
          level: { type: "STRING", enum: ["Core", "Practiced", "Exposure"], description: "Core = central to multiple projects; Practiced = clearly done well at least once; Exposure = touched on but thin evidence." },
          evidence: { type: "STRING", description: "The specific project/phrase this skill is drawn from. 8 words max." },
        },
        required: ["skill", "level", "evidence"],
      },
    },
    technical_skills: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "Step 6 — plain names only, no evidence/scores: tools and craft techniques (e.g. 'Figma', 'Design Systems', 'Prototyping'). 3-8 items.",
    },
    soft_skills: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "Step 6 — plain names only: individual work-style traits evidenced by how they work (e.g. 'Time Management', 'Adaptability', 'Self-direction'). 3-6 items.",
    },
    interpersonal_skills: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "Step 6 — plain names only: traits that only show up around other people (e.g. 'Communication', 'Mentoring', 'Stakeholder Management'). 3-6 items.",
    },
    skill_profile: {
      type: "ARRAY",
      description: "Step 6 — the craft skills from `skills` grouped into 3-6 named categories that sum to ~100%, for a donut breakdown. Fold a thin category into a bigger one rather than padding it out with invented categories.",
      items: {
        type: "OBJECT",
        properties: {
          category: { type: "STRING", description: "e.g. 'Brand & Identity', 'UI/UX', 'Motion'." },
          pct: { type: "INTEGER", description: "Share of this category, 1-100. All categories together should sum to ~100." },
          subskills: { type: "ARRAY", items: { type: "STRING" }, description: "2-5 specific skills inside this category. Name only." },
          tools: { type: "ARRAY", items: { type: "STRING" }, description: "Tools used for this category, if evidenced. Empty array otherwise." },
          domain: { type: "STRING", description: "Industry/sector this category's work was done in, if evidenced; 'Not specified' otherwise." },
          sector: { type: "STRING", description: "B2B/B2C/B2B2C/D2C for this category's work, if evidenced; 'Not specified' otherwise." },
        },
        required: ["category", "pct", "subskills", "tools", "domain", "sector"],
      },
    },
    persona_traits: {
      type: "ARRAY",
      description: "Step 3 — 3-4 spectrum tensions that most usefully describe how this person works, each placed with an evidenced score rather than left buried in a sentence (e.g. a case study that's all polished visuals with no visible process reads as execution-heavy/research-light — that placement belongs here, not just as a gap sentence). Pick whichever tensions are most revealing for this person; typical ones: execution/production craft vs. research/process depth, visual craft vs. strategic/business framing, fast-and-prolific vs. deep-and-iterative, solo maker vs. systems/team thinking.",
      items: {
        type: "OBJECT",
        properties: {
          left_label: { type: "STRING", description: "The pole at score 1, e.g. 'Execution-led'." },
          right_label: { type: "STRING", description: "The pole at score 5, e.g. 'Research-led'." },
          score: { type: "INTEGER", description: "1-5 placement on the spectrum between left_label (1) and right_label (5). Use 3 only if the evidence genuinely shows both, not as a default when unsure." },
          evidence: { type: "STRING", description: "The specific project/phrase that places them here. 8 words max." },
        },
        required: ["left_label", "right_label", "score", "evidence"],
      },
    },
    niche: {
      type: "STRING",
      description: "Within the identified role, a sub-specialization that recurs across 2+ projects or is explicitly self-described (e.g. Research, Motion Design). If no recurring niche, output 'Not specified'.",
    },
    domain: {
      type: "STRING",
      description: "Named industries/sectors of past work (e.g. Healthcare, Fintech, EdTech) aggregated across all case studies. Report the dominant domain(s), or 'Cross-domain' if none dominates.",
    },
    sector: {
      type: "STRING",
      description: "B2B / B2C / B2B2C / D2C, inferred from who the end-user is in each case study. Report the dominant pattern across the portfolio.",
    },
    work_experience: {
      type: "NUMBER",
      description: "Total years of professional experience as a precise decimal, rounded to the nearest 0.5 (e.g. 0, 0.5, 1, 1.5, 2, 2.5, 3 ...). Sum professional duration from the resume/experience section; if absent, infer from earliest dated project or explicit claims. Never output a range — always a single best-evidenced decimal number, rounded to the nearest 0.5.",
    },
    type_of_work_wanted: {
      type: "STRING",
      description: "Explicit 'target roles' / 'open to' language if present; otherwise infer from which project types are most recent, prominent, or polished.",
    },
    team_work_proficiency: {
      type: "OBJECT",
      description: "Scan case-study process sections for collaboration language ('worked closely with', 'led a team of X', 'solo project', 'cross-functional'). Tag each project Solo/Collaborative/Leadership.",
      properties: {
        mode: { type: "STRING", enum: ["Solo", "Collaborative", "Leadership", "Mixed"] },
        key_points: { type: "ARRAY", items: { type: "STRING" }, description: "1-3 compact chips citing the specific language/project found. 8 words max each." },
      },
      required: ["mode", "key_points"],
    },
    understanding_of_business: {
      type: "OBJECT",
      description: "Whether case studies frame the problem in business terms (goals, KPIs, ROI) vs purely visual/UI framing.",
      properties: {
        score: { type: "STRING", enum: ["Strong", "Partial", "Absent"] },
        key_points: { type: "ARRAY", items: { type: "STRING" }, description: "1-3 compact evidence chips. 8 words max each." },
      },
      required: ["score", "key_points"],
    },
    foundational_clarity: {
      type: "OBJECT",
      description: "Whether each case study follows a legible problem → process → solution structure with visible reasoning, not just polished screens.",
      properties: {
        score: { type: "STRING", enum: ["High", "Medium", "Low"] },
        key_points: { type: "ARRAY", items: { type: "STRING" }, description: "1-3 compact evidence chips. 8 words max each." },
      },
      required: ["score", "key_points"],
    },
    learning: {
      type: "OBJECT",
      description: "Evidence of active skill development: courses/certifications, a learning-focused case study, workshops, or visible skill progression across dated work.",
      properties: {
        present: { type: "BOOLEAN" },
        key_points: { type: "ARRAY", items: { type: "STRING" }, description: "1-3 compact evidence chips. 8 words max each." },
      },
      required: ["present", "key_points"],
    },
    contributing_back: {
      type: "OBJECT",
      description: "Community involvement: writing, mentoring, speaking, open-source, teaching.",
      properties: {
        present: { type: "BOOLEAN" },
        types: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["present", "types"],
    },
    tool_proficiency: {
      type: "ARRAY",
      description: "Software/tools used to create the work. Search the entire source: resume skills, project process, project captions, portfolio UI text, screenshots, and AI-tool mentions. Include tool names from a tools/logo grid only when the tool name is readable or clearly stated; otherwise use project/process evidence. Do not leave empty if any real tool name appears anywhere.",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          emphasis: {
            type: "INTEGER",
            description: "How central this tool is to their process: 3 = repeated across multiple projects/central workflow, 2 = used meaningfully in project/resume evidence, 1 = appears once, in a readable tool list, or in screenshot evidence.",
          },
        },
        required: ["name", "emphasis"],
      },
    },
    ai_proficiency: {
      type: "OBJECT",
      description: "AI tools/workflow mentions (Midjourney, ChatGPT, Figma AI, prompt engineering, AI-assisted synthesis).",
      properties: {
        present: { type: "BOOLEAN" },
        mode: { type: "STRING", enum: ["generative", "analytical", "both", "none"] },
        tools: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["present", "mode", "tools"],
    },
    real_work_validation: {
      type: "OBJECT",
      description: "Ratio of projects tied to named, verifiable clients/companies vs unlabeled personal/speculative projects.",
      properties: {
        validated_count: { type: "INTEGER" },
        unvalidated_count: { type: "INTEGER" },
        key_points: { type: "ARRAY", items: { type: "STRING" }, description: "Name actual client/company/project names found. 8 words max each." },
      },
      required: ["validated_count", "unvalidated_count", "key_points"],
    },
    career_switching: {
      type: "OBJECT",
      description: "A prior, unrelated career mentioned in the bio ('previously worked in...', 'self-taught', 'transitioned from...').",
      properties: {
        detected: { type: "BOOLEAN" },
        journey: {
          type: "ARRAY",
          items: { type: "STRING" },
          description: "2-3 short stage labels in order, e.g. ['Marketing, 4 yrs', 'Self-taught UX, 2023', 'Product Designer']. Empty array if not detected.",
        },
      },
      required: ["detected", "journey"],
    },
    location: {
      type: "STRING",
      description: "From resume header, contact section, or about page. 'Not specified' if not explicitly stated — never guess from language/timezone cues.",
    },
    work_preference: {
      type: "STRING",
      description: "Stated preference language ('open to remote', 'based in X, open to relocate'). 'Not specified' if absent.",
    },
    salary_expectations: {
      type: "STRING",
      description: "Always output exactly: 'Not extractable from portfolio — requires direct input'. Never attempt to infer this.",
    },
    current_status: {
      type: "STRING",
      description: "Explicit status language ('currently at X', 'open to work', 'on notice period'). 'Not specified' if absent.",
    },
    links: {
      type: "OBJECT",
      description: "Contact/profile/social URLs found verbatim in the portfolio or resume text — so a viewer can reach this person's real profiles without the designer having to type them in separately. Before filling this in, do one dedicated full pass over the ENTIRE source text (resume header/contact block, portfolio footer, about/contact page, any social-icon row) purely to inventory every URL and handle mentioned — do not stop after finding the first one or two, resumes and portfolio footers routinely list four or more (LinkedIn, GitHub/Behance/Dribbble, a personal site, and often a YouTube/Twitter/Instagram handle too). Only fill a field if that exact URL is present in the source text; leave it null otherwise. Never construct a URL from a handle or platform name.",
      properties: {
        linkedin: { type: "STRING", nullable: true },
        github: { type: "STRING", nullable: true },
        behance: { type: "STRING", nullable: true },
        dribbble: { type: "STRING", nullable: true },
        personal_website: { type: "STRING", nullable: true, description: "A personal/portfolio domain distinct from the main portfolio_link already on file, if a different one is mentioned in the text (e.g. a blog or a separate case-study site)." },
        email: { type: "STRING", nullable: true },
        other: {
          type: "ARRAY",
          description: "Every other named platform link found (X/Twitter, Instagram, YouTube, Medium, Notion, Threads, TikTok, etc.) that doesn't fit the named fields above — this is a catch-all, not an afterthought, so include ALL of them, not just the first one found.",
          items: {
            type: "OBJECT",
            properties: {
              platform: { type: "STRING" },
              url: { type: "STRING" },
            },
            required: ["platform", "url"],
          },
        },
      },
      required: ["linkedin", "github", "behance", "dribbble", "personal_website", "email", "other"],
    },
    summary: {
      type: "STRING",
      description: "One compact hiring read, 12-18 words max. It will be displayed as a visual callout, not a paragraph.",
    },
    recruiter_highlights: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "3-5 chip-sized shortlist signals, 3-8 words each. Cite specifics (project, client, metric, tool), never generic praise. If evidence is thin, say it plainly.",
    },
    notable_works: {
      type: "ARRAY",
      description: "3-6 of the strongest, most representative case studies/projects found in the portfolio or resume, picked so a recruiter can click straight into the best evidence instead of hunting for it. Only include a project you can point to a specific name/title for in the source text. Only set `link` when a specific URL for that individual project (a case-study permalink, live site, or Behance/Dribbble shot) appears in the text — leave it null rather than pointing everything at the general portfolio_link. Empty array if the source has no individually-identifiable projects.",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING", description: "The project/case-study name or title, exactly as named in the source." },
          link: { type: "STRING", nullable: true, description: "The specific URL for this project, only if one appears in the text; null otherwise." },
          client: { type: "STRING", nullable: true, description: "Named client/company, only if stated; null if self-initiated, academic, or unnamed." },
          summary: { type: "STRING", description: "A project-block caption, 6-10 words max, drawn from the actual case-study text." },
        },
        required: ["title", "link", "client", "summary"],
      },
    },
    testimonials: {
      type: "ARRAY",
      description: "Direct quotes of praise/endorsement about this person, only if they appear verbatim in the resume or portfolio text (a references section, a client/manager quote embedded in a case study, a LinkedIn recommendation pasted in, etc.). Never invent, paraphrase beyond trimming, or infer a testimonial from a project description — if no such quote is present anywhere in the source, output an empty array.",
      items: {
        type: "OBJECT",
        properties: {
          quote: { type: "STRING", description: "The endorsement, verbatim or lightly trimmed for length. 40 words max." },
          author: { type: "STRING", nullable: true, description: "The person quoted, if named; null if unnamed/anonymous." },
          role: { type: "STRING", nullable: true, description: "The author's role/title, if stated; null otherwise." },
          source: { type: "STRING", nullable: true, description: "Where this quote came from, e.g. 'Resume — References', 'Portfolio — client quote'; null if unclear." },
        },
        required: ["quote", "author", "role", "source"],
      },
    },
    competency_matrix: {
      type: "ARRAY",
      description: "Step 6 — a fixed five-point competency map for a pentagon/radar info-graphic. Exactly these five axes, in this order, each scored from the same evidence as the corresponding snapshot field: 'Design Core' (foundational_clarity), 'Collaboration' (team_work_proficiency), 'Business Understanding' (understanding_of_business), 'Leadership' (leadership scope within team_work_proficiency / dimension_ratings), 'Continuous Learning' (learning). This is a click-to-expand UI: the vertex itself only shows the score, but the panel it opens is the one place this profile explains its reasoning in full, so give it real substance — don't hold back detail to keep the chart tidy.",
      items: {
        type: "OBJECT",
        properties: {
          axis: { type: "STRING", enum: ["Design Core", "Collaboration", "Business Understanding", "Leadership", "Continuous Learning"] },
          score: { type: "INTEGER", description: "0-4." },
          reasoning: {
            type: "STRING",
            description: "2-3 sentences, written directly to the person, explaining why this axis landed at this score: what's genuinely present in their work, and — unless the score is a 4 — what's missing or thin that would need to show up for the score to go higher. Specific to their actual work, never generic filler like 'shows good potential'.",
          },
          evidence: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "2-4 concrete, specific facts that back up the score — a named project, a stated responsibility, a tool, a quantified outcome. Up to 14 words each. Every score above 0 needs at least 2 of these; thin evidence is a sign the score itself is too generous.",
          },
        },
        required: ["axis", "score", "reasoning", "evidence"],
      },
    },
    dimension_ratings: {
      type: "ARRAY",
      description: "Step 4 — the strong-zones/growth-zones map, and the only place a strength or a growth area gets stated anywhere in this profile. Rate 4-6 dimensions that are actually the real question for THIS person, not a fixed list applied identically to everyone — pick whichever framing fits their stage and work (e.g. execution craft, research/process depth, business framing, presentation/curation, clarity of positioning, systems thinking, leadership scope for someone senior). Spread scores honestly across the real range so the set reads as a genuine map of strong vs. growing areas, not a wall of one score.",
      items: {
        type: "OBJECT",
        properties: {
          dimension: { type: "STRING" },
          score: { type: "STRING", enum: ["Strong", "Good", "Partial", "Developing", "Unclear", "Weak"] },
          evidence: { type: "STRING", description: "One compact evidence chip: phrase, project name, or fact. 8 words max." },
        },
        required: ["dimension", "score", "evidence"],
      },
    },
    career_timeline: {
      type: "ARRAY",
      description: "Step 5 — a reconstruction of this person's professional (and, where relevant, academic) history for a spiral timeline UI, built from whatever the resume actually lists — most resumes already give this for free as a reverse-chronological list of roles/education. One entry per role or academic stage actually found, starting at year_index 1 for the earliest and increasing sequentially — not a rigid one-per-calendar-year grid, and not padded with filler entries for years nothing happened. Each entry rates the same five growth axes used elsewhere in this profile (business framing, foundational clarity/craft, leadership/team scope, active learning, community contribution) so a viewer can see exactly where an inflection point happened and read why. Approximate/relative sequencing from real resume facts (e.g. inferring a year from '3 years at X' plus a later stated year, or from work_experience plus the current date) is expected and fine. Output an empty array only when there is genuinely no discernible professional or academic history at all — never merely because exact dates are missing, and never invent a company, title, or year that isn't grounded in the source.",
      items: {
        type: "OBJECT",
        properties: {
          year_index: { type: "INTEGER", description: "1 = earliest entry, increasing sequentially." },
          calendar_year: { type: "STRING", nullable: true, description: "Calendar year (e.g. '2022'), stated outright or safely derived from resume facts (total experience, a later stated year, the current date). Null only when truly no year signal exists anywhere for this entry." },
          title: { type: "STRING", nullable: true, description: "Job title/role or academic stage held then, if evidenced; null otherwise." },
          category: { type: "STRING", enum: ["Academics", "Work Experience"], description: "Whether this year was primarily academic (school/college) or professional work — for a two-color spiral timeline." },
          business: { type: "INTEGER", description: "0-3, same scale as understanding_of_business." },
          clarity: { type: "INTEGER", description: "0-3, same scale as foundational_clarity." },
          leadership: { type: "INTEGER", description: "0-3, same scale as team_work_proficiency." },
          learning: { type: "INTEGER", description: "0-3, same scale as learning." },
          community: { type: "INTEGER", description: "0-3, same scale as contributing_back." },
          highlight: { type: "STRING", description: "The concrete driver of any jump that year — a promotion, expanded leadership scope, a notable project, a certification, speaking/community activity. Empty string if nothing notable that year. 10 words max." },
        },
        required: ["year_index", "calendar_year", "title", "category", "business", "clarity", "leadership", "learning", "community", "highlight"],
      },
    },
    career_trajectory: {
      type: "OBJECT",
      description: "A forward-looking read of the next ~5 years, grounded in the actual trend visible in career_timeline when present, or otherwise in dimension_ratings/persona_traits/stage as a single-point read — e.g. rising leadership/business framing late in the timeline while craft plateaus reads as trending toward a leadership/strategic role, not a pure-craft one. Never generic career advice disconnected from this person's specific evidenced trend.",
      properties: {
        trend_summary: { type: "STRING", description: "One compact sentence naming the dominant trend and what's driving it. 20 words max." },
        projected_roles: {
          type: "ARRAY",
          description: "Up to 3 roles this person is trending toward, strongest-fit first. Empty array if no legible trend.",
          items: {
            type: "OBJECT",
            properties: {
              role: { type: "STRING" },
              rationale: { type: "STRING", description: "Tied to a specific trend/dimension, not generic. 12 words max." },
              fit_dimension: { type: "STRING", enum: ["Business", "Clarity", "Leadership", "Learning", "Community"], description: "Which growth axis is mainly driving this projection." },
            },
            required: ["role", "rationale", "fit_dimension"],
          },
        },
      },
      required: ["trend_summary", "projected_roles"],
    },
  },
  required: [
    "name", "stage", "role", "skills", "technical_skills", "soft_skills", "interpersonal_skills",
    "skill_profile", "persona_traits", "niche", "domain", "sector", "work_experience",
    "type_of_work_wanted", "team_work_proficiency", "understanding_of_business", "foundational_clarity",
    "learning", "contributing_back", "tool_proficiency", "ai_proficiency",
    "real_work_validation", "career_switching", "location", "work_preference",
    "salary_expectations", "current_status", "links", "summary", "recruiter_highlights",
    "notable_works", "testimonials", "competency_matrix", "dimension_ratings", "career_timeline", "career_trajectory",
  ],
};

/* ── Model providers ─────────────────────────────────────────────────────────
   Same prompt, same schema, same evidence for both — only the wire format
   differs. Gemini: PDFs via its Files API, schema in its own OpenAPI dialect.
   Mistral: PDFs as public document_url parts, images as data URLs (max 8),
   schema converted to standard JSON Schema for strict structured output. ── */

type Provider = "gemini" | "mistral";
type ProviderInput = {
  rawText: string;
  images: LoadedImage[]; // fair-ordered; each provider takes as many as it allows
  pdfDocs: Array<{ label: string; url: string }>;
};
type ProviderSuccess = { ok: true; profile: Record<string, unknown>; model: string; imagesUsed: number; documentsUsed: string[] };
type ProviderResult = ProviderSuccess | { ok: false; error: string };

const contentIntro = (rawText: string) =>
  `PORTFOLIO & RESUME CONTENT:\n\n${rawText || "(no text could be extracted — read the attached documents)"}`;
const docNote = (label: string) =>
  `--- Attached document: ${label}. Read every page, including text that only appears inside images. ---`;
const imageNote = (label: string) => `[Image — ${label}]`;
const FINAL_ASK = "Analyze the above (text, attached documents and the labelled images) and return the structured profile now.";

function parseJsonOutput(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const v = JSON.parse(cleaned);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

// Google's "high demand" 503s: retry once, then send the same request to these
const GEMINI_FALLBACK_MODELS = (Deno.env.get("GEMINI_FALLBACK_MODELS") ?? "gemini-3.5-flash,gemini-2.5-flash")
  .split(",").map((m) => m.trim()).filter((m) => m && m !== GEMINI_MODEL);

async function runGemini(input: ProviderInput): Promise<ProviderResult> {
  if (!GEMINI_API_KEY) return { ok: false, error: "GEMINI_API_KEY not set" };
  const pdfParts = await Promise.all(input.pdfDocs.map(pdfToPart));
  const startedAt = Date.now();
  const busy: string[] = [];
  let r = await runGeminiOnce(input, pdfParts, GEMINI_MODEL);
  if (!r.ok && r.busy) {
    await new Promise((ok) => setTimeout(ok, 3000));
    r = await runGeminiOnce(input, pdfParts, GEMINI_MODEL);
  }
  for (const model of GEMINI_FALLBACK_MODELS) {
    if (r.ok || !r.busy || Date.now() - startedAt > 90000) break;
    busy.push(r.error);
    r = await runGeminiOnce(input, pdfParts, model);
  }
  if (!r.ok && busy.length) return { ok: false, error: `${busy.join(" | ")} | ${r.error}` };
  return r;
}

async function runGeminiOnce(input: ProviderInput, pdfParts: Array<unknown | null>, model: string): Promise<ProviderResult & { busy?: boolean }> {
  const images = input.images.slice(0, MAX_IMAGES_GEMINI);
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
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 12000, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
      }),
    });
    if (!res.ok) {
      const busy = [500, 502, 503, 504].includes(res.status) || (model !== GEMINI_MODEL && [404, 429].includes(res.status));
      return { ok: false, busy, error: `Gemini (${model}) ${res.status}: ${(await res.text()).slice(0, 300)}` };
    }
    const data = await res.json();
    const raw: string = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    const finish = data?.candidates?.[0]?.finishReason ?? data?.promptFeedback?.blockReason ?? "unknown";
    if (!raw) return { ok: false, error: `Gemini returned no text (reason: ${finish})` };
    const profile = parseJsonOutput(raw);
    if (!profile) return { ok: false, error: `Gemini JSON parse failed (finish: ${finish}): …${raw.slice(-200)}` };
    return { ok: true, profile, model, imagesUsed: images.length, documentsUsed: docs.map((d) => d.label) };
  } catch (err) {
    return { ok: false, busy: true, error: `Gemini (${model}) request failed: ${(err as Error).message}` };
  }
}

// Gemini's OpenAPI-style schema → standard JSON Schema for Mistral's strict
// mode: lowercase types, nullable → [type, "null"], every object closed and
// every key required (nullable keys can still be null).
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
    ...input.pdfDocs.flatMap((d) => [
      { type: "text", text: docNote(d.label) },
      { type: "document_url", document_url: d.url },
    ]),
    ...images.flatMap((img) => [
      { type: "text", text: imageNote(img.label) },
      { type: "image_url", image_url: img.data ? `data:${img.mimeType};base64,${img.data}` : img.url },
    ]),
    { type: "text", text: FINAL_ASK },
  ];

  const send = (responseFormat: unknown, system: string) =>
    fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${MISTRAL_API_KEY}` },
      body: JSON.stringify({
        model: MISTRAL_MODEL,
        temperature: 0.4,
        max_tokens: 8000,
        response_format: responseFormat,
        messages: [
          { role: "system", content: system },
          { role: "user", content },
        ],
      }),
    });

  try {
    let res = await send(
      { type: "json_schema", json_schema: { name: "designer_profile", schema: MISTRAL_SCHEMA, strict: true } },
      SYSTEM_PROMPT,
    );
    // if strict mode rejects the schema, don't sink the run — retry in plain
    // JSON mode with the schema spelled out in the instructions instead
    if (res.status === 400 || res.status === 422) {
      const strictErr = (await res.text()).slice(0, 300);
      // a wrong model id fails the same way in any mode — don't waste a second call
      if (/invalid_model/i.test(strictErr)) {
        return { ok: false, error: `Mistral model "${MISTRAL_MODEL}" isn't available to this key — set MISTRAL_MODEL. ${strictErr}` };
      }
      res = await send(
        { type: "json_object" },
        `${SYSTEM_PROMPT}\n\nReturn ONLY one JSON object that matches this JSON Schema exactly, with every key present:\n${JSON.stringify(MISTRAL_SCHEMA)}`,
      );
      if (!res.ok) {
        return { ok: false, error: `Mistral ${res.status}: ${(await res.text()).slice(0, 300)} (strict attempt: ${strictErr})` };
      }
    }
    if (!res.ok) return { ok: false, error: `Mistral ${res.status}: ${(await res.text()).slice(0, 300)}` };

    const data = await res.json();
    const msg = data?.choices?.[0]?.message?.content;
    const raw = typeof msg === "string"
      ? msg
      : Array.isArray(msg) ? msg.map((p: { text?: string }) => p?.text ?? "").join("") : "";
    if (!raw) return { ok: false, error: `Mistral returned no text (finish_reason: ${data?.choices?.[0]?.finish_reason ?? "unknown"})` };
    const profile = parseJsonOutput(raw);
    if (!profile) return { ok: false, error: `Mistral JSON parse failed: ${raw.slice(0, 200)}` };
    return { ok: true, profile, model: MISTRAL_MODEL, imagesUsed: images.length, documentsUsed: input.pdfDocs.map((d) => d.label) };
  } catch (err) {
    return { ok: false, error: `Mistral request failed: ${(err as Error).message}` };
  }
}

function providerOrder(requested: unknown): Provider[] {
  const want = String(requested || AI_PROVIDER).toLowerCase();
  if (want === "gemini") return ["gemini"];
  if (want === "mistral") return ["mistral"];
  const order: Provider[] = [];
  if (GEMINI_API_KEY) order.push("gemini");
  if (MISTRAL_API_KEY) order.push("mistral");
  return order;
}

/* ── Main handler ────────────────────────────────────────────────────────── */

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  let user_id = "";

  try {
    const body = await req.json();
    user_id = body.user_id ?? "";

    if (!user_id) {
      return new Response(
        JSON.stringify({ error: "user_id is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    await dbUpdate(user_id, { ai_profile_status: "pending" });

    const { extracted, scrapedAt } = await dbFetchExtracted(user_id);
    if (!extracted) {
      await dbUpdate(user_id, { ai_profile_status: "failed" });
      return new Response(
        JSON.stringify({ error: "No extracted_profile found — run extract-profile-data first" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // facts from an older scrape (a different resume/portfolio) are only kept
    // if the team checked them; otherwise they could describe old material
    const latestFacts = await dbFetchFacts(user_id);
    const factsFresh = !!latestFacts && (!scrapedAt || Date.parse(latestFacts.created_at) >= Date.parse(scrapedAt) || latestFacts.checks.length > 0);
    const factsRun = factsFresh ? latestFacts : null;
    const rawText = [factsSection(factsRun), buildRawText(extracted)].filter((s) => s.trim()).join("\n\n");
    const pdfDocs = collectPdfDocs(extracted);
    const images = await loadImages(collectImages(extracted, MAX_IMAGES_GEMINI));

    // nothing to read at all — text, screenshots or documents
    if (!rawText.trim() && !images.length && !pdfDocs.length) {
      await dbUpdate(user_id, { ai_profile_status: "failed" });
      return new Response(
        JSON.stringify({ error: "We couldn't read your resume or portfolio. Try a PDF, or paste a link instead." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const order = providerOrder(body.provider);
    if (!order.length) {
      await dbUpdate(user_id, { ai_profile_status: "failed" });
      return new Response(
        JSON.stringify({ error: "No AI provider configured — set GEMINI_API_KEY and/or MISTRAL_API_KEY" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // try each provider in order; a failure (quota, outage, bad output) falls through to the next
    const input: ProviderInput = { rawText, images, pdfDocs };
    const providerErrors: string[] = [];
    let success: ProviderSuccess | null = null;
    let usedProvider: Provider | null = null;
    for (const p of order) {
      const r = p === "gemini" ? await runGemini(input) : await runMistral(input);
      if (r.ok) {
        success = r;
        usedProvider = p;
        break;
      }
      providerErrors.push(`${p}: ${r.error}`);
    }

    if (!success) {
      await dbUpdate(user_id, { ai_profile_status: "failed" });
      return new Response(
        JSON.stringify({ error: "AI analysis failed", tried: order, details: providerErrors }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const profile = success.profile;
    profile.generated_at = new Date().toISOString();
    profile.images_analyzed = success.imagesUsed;
    profile.documents_analyzed = success.documentsUsed;
    profile.ai_provider = usedProvider;
    profile.ai_model = success.model;
    if (providerErrors.length) profile.provider_fallback = providerErrors;
    overlayFacts(profile, appliedFacts(factsRun));
    // what this profile was built from (shown in the admin)
    profile.built_from = {
      facts_run: factsRun ? { id: factsRun.id, created_at: factsRun.created_at, checked: factsRun.checks.length } : null,
      facts_skipped_as_stale: !!latestFacts && !factsRun,
      portfolio_pages: extracted.portfolio?.pages?.length ?? 0,
      resume: !!(extracted.resume?.text || extracted.resume?.source_url),
      linked_works_opened: (extracted.outlinks ?? []).filter((o) => o.status === "opened").length,
    };

    await dbUpdate(user_id, {
      ai_profile: profile,
      ai_profile_status: "done",
      ai_profile_updated_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({ success: true, provider: usedProvider, model: success.model, ai_profile: profile }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err) {
    const msg = (err as Error).message ?? "unknown error";
    if (user_id) {
      await dbUpdate(user_id, { ai_profile_status: "failed" }).catch(() => {});
    }
    return new Response(
      JSON.stringify({ error: msg }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
