// profile-headline — drafts the one-liner on a designer's Network card (and
// their published page) from their own resume and portfolio, plus up to
// three skills. The signed-in user calls it for themselves; it only returns
// a suggestion, the app saves it (the user can edit it after).
//
//   POST  Authorization: Bearer <user's access token>
//   → { headline: string, skills: string[] }
//
// Resume / portfolio PDFs go to Gemini as documents; links are read as text
// through Jina's reader. Nothing is stored except headline_generated_at,
// which spaces calls out (one every COOLDOWN_S per person).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as encodeBase64 } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODELS = (Deno.env.get("GEMINI_FALLBACK_MODELS") ?? "gemini-3.5-flash,gemini-2.5-flash")
  .split(",").map((m) => m.trim()).filter((m) => m && m !== GEMINI_MODEL);
const JINA_API_KEY = Deno.env.get("JINA_API_KEY") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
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

const COOLDOWN_S = 20;
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const MAX_TEXT = 12000;
const HEADLINE_MAX = 110;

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

async function whoIs(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY || SERVICE_ROLE_KEY, Authorization: auth } });
  if (!res.ok) return null;
  const u = await res.json();
  return u?.id ?? null;
}

// deno-lint-ignore no-explicit-any
async function loadProfile(id: string): Promise<Record<string, any> | null> {
  const cols = "name,career_stage,designation,company,stream,school_name,standard,design_area,portfolio_link,portfolio_file_url,resume_link,resume_file_url,headline_generated_at";
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}&select=${cols}`, { headers: DB_HEADERS });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function stamp(id: string) {
  await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...DB_HEADERS, Prefer: "return=minimal" },
    body: JSON.stringify({ headline_generated_at: new Date().toISOString() }),
  });
}

const isPdf = (url: string) => /\.pdf($|[?#])/i.test(url);
const withScheme = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

// a PDF (an uploaded file or a link straight to one) → a document part;
// anything else → readable text from Jina
async function sourcePart(label: string, url: string | null): Promise<Part[]> {
  if (!url) return [];
  const u = withScheme(url);
  try {
    if (isPdf(u)) {
      const res = await fetch(u);
      if (!res.ok) return [];
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length || bytes.length > MAX_PDF_BYTES) return [{ text: `${label}: ${u} (file too large to read)` }];
      return [{ text: `--- ${label} (PDF attached) ---` }, { inlineData: { mimeType: "application/pdf", data: encodeBase64(bytes) } }];
    }
    const res = await fetch(`https://r.jina.ai/${u}`, {
      headers: { Accept: "text/plain", ...(JINA_API_KEY ? { Authorization: `Bearer ${JINA_API_KEY}` } : {}) },
    });
    if (!res.ok) return [{ text: `${label}: ${u} (couldn't be read)` }];
    const text = (await res.text()).replace(/\n{3,}/g, "\n\n").slice(0, MAX_TEXT);
    return [{ text: `--- ${label} (${u}) ---\n${text}` }];
  } catch {
    return [{ text: `${label}: ${u} (couldn't be read)` }];
  }
}

const SYSTEM = `You write the one-line headline on a designer's public profile card, which hiring teams read.
Work only from the resume and portfolio given. Never invent employers, clients, awards or numbers.
Rules for the headline:
- One sentence, at most ${HEADLINE_MAX} characters, no trailing full stop needed.
- Describe who they are and what they do best, e.g. "Product designer who turns messy fintech flows into calm, simple screens".
- Plain words. No buzzwords ("passionate", "creative mind", "visionary", "ninja"), no emoji, no quotes, no first person "I".
- If they're a student, it can say so.
Skills: up to 3 short design skill names that their work actually shows (e.g. "UX/UI design", "Brand design", "Motion design").`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    skills: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["headline", "skills"],
};

async function ask(model: string, parts: Part[]): Promise<{ headline: string; skills: string[] } | null> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 400, responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
  });
  if (!res.ok) {
    console.warn(`profile-headline: ${model} ${res.status} ${(await res.text()).slice(0, 200)}`);
    return null;
  }
  const data = await res.json();
  const raw = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    const out = JSON.parse(raw);
    return { headline: String(out.headline ?? ""), skills: Array.isArray(out.skills) ? out.skills.map(String) : [] };
  } catch {
    return null;
  }
}

function tidy(h: string): string {
  let s = h.replace(/\s+/g, " ").replace(/^["'“”]+|["'“”]+$/g, "").trim();
  if (s.length > HEADLINE_MAX) s = s.slice(0, HEADLINE_MAX).replace(/[\s,;:–-]+\S*$/, "").trim();
  return s.replace(/\.$/, "");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const id = await whoIs(req);
    if (!id) return json({ error: "Sign in again to do this." }, 401);
    if (!GEMINI_API_KEY) return json({ error: "Writing isn't set up yet." }, 503);

    const p = await loadProfile(id);
    if (!p) return json({ error: "Profile not found" }, 404);

    const last = p.headline_generated_at ? Date.parse(p.headline_generated_at) : 0;
    if (Date.now() - last < COOLDOWN_S * 1000) return json({ error: "Give it a few seconds and try again." }, 429);

    const resume = p.resume_link || p.resume_file_url || null;
    const portfolio = p.portfolio_link || p.portfolio_file_url || null;
    if (!resume && !portfolio) return json({ error: "Add your portfolio or resume first." }, 400);
    await stamp(id);

    const role = p.career_stage === "working"
      ? ["Working", [p.designation, p.company].filter(Boolean).join(" at ")].filter(Boolean).join(": ")
      : p.career_stage === "student"
        ? ["Student", [p.standard, p.stream, p.school_name].filter(Boolean).join(", ")].filter(Boolean).join(": ")
        : "";
    const [resumeParts, portfolioParts] = await Promise.all([sourcePart("Resume", resume), sourcePart("Portfolio", portfolio)]);
    const parts: Part[] = [
      { text: [`Name: ${p.name ?? ""}`, role && `What they told us: ${role}`, p.design_area && `Design area: ${p.design_area}`].filter(Boolean).join("\n") },
      ...resumeParts,
      ...portfolioParts,
      { text: "Write the headline and skills." },
    ];

    let out: { headline: string; skills: string[] } | null = null;
    for (const model of [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS]) {
      out = await ask(model, parts);
      if (out?.headline) break;
    }
    if (!out?.headline) return json({ error: "Couldn't write one right now. Try again in a bit." }, 502);

    const skills = [...new Set(out.skills.map((s) => s.trim()).filter((s) => s && s.length <= 40))].slice(0, 3);
    return json({ headline: tidy(out.headline), skills });
  } catch (err) {
    console.error("profile-headline:", (err as Error).message);
    return json({ error: "Couldn't write one right now. Try again in a bit." }, 500);
  }
});
