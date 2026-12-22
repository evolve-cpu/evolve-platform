// company-about — drafts the "About" line on a company's home in the
// evolve for companies app (/companies/app) from its own website.
// The signed-in company member calls it for their company; it only returns
// a suggestion, the app saves it (they can edit it after).
//
//   POST  Authorization: Bearer <user's access token>
//   → { about: string }
//
// The website is read as text through Jina's reader. Nothing is stored here.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODELS = (Deno.env.get("GEMINI_FALLBACK_MODELS") ?? "gemini-3.5-flash,gemini-2.5-flash")
  .split(",").map((m) => m.trim()).filter((m) => m && m !== GEMINI_MODEL);
const JINA_API_KEY = Deno.env.get("JINA_API_KEY") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const MAX_TEXT = 10000;
const ABOUT_MAX = 300;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const withScheme = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

// the caller's own company, read with their token so RLS decides
async function myCompany(auth: string): Promise<{ name: string; website: string | null } | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/companies?select=name,website&limit=1`, {
    headers: { apikey: ANON_KEY, Authorization: auth },
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function readSite(url: string): Promise<string> {
  try {
    const res = await fetch(`https://r.jina.ai/${withScheme(url)}`, {
      headers: { Accept: "text/plain", ...(JINA_API_KEY ? { Authorization: `Bearer ${JINA_API_KEY}` } : {}) },
    });
    if (!res.ok || !res.body) return "";
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let text = "";
    while (text.length < MAX_TEXT) {
      const { value, done } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
    }
    reader.cancel().catch(() => {});
    return text.replace(/\n{3,}/g, "\n\n").slice(0, MAX_TEXT);
  } catch {
    return "";
  }
}

const SYSTEM = `You write the short "About" paragraph on a company's profile, which young designers read before accepting an intro from them.
Work only from the website text given. Never invent clients, awards, numbers or locations.
Rules:
- One or two sentences, at most ${ABOUT_MAX} characters.
- Say what the company does and for whom, in plain words.
- No buzzwords ("innovative", "cutting-edge", "world-class", "passionate"), no emoji, no first person ("we").
- If the website text is empty or unclear, return an empty string.`;

async function ask(model: string, prompt: string): Promise<string | null> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 300,
        responseMimeType: "application/json",
        responseSchema: { type: "OBJECT", properties: { about: { type: "STRING" } }, required: ["about"] },
      },
    }),
  });
  if (!res.ok) {
    console.warn(`company-about: ${model} ${res.status} ${(await res.text()).slice(0, 200)}`);
    return null;
  }
  const data = await res.json();
  const raw = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    return String(JSON.parse(raw).about ?? "");
  } catch {
    return null;
  }
}

function tidy(s: string): string {
  let t = s.replace(/\s+/g, " ").replace(/^["'“”]+|["'“”]+$/g, "").trim();
  if (t.length > ABOUT_MAX) t = t.slice(0, ABOUT_MAX).replace(/[\s,;:–-]+\S*$/, "").trim() + ".";
  return t;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Sign in again to do this." }, 401);
    if (!GEMINI_API_KEY) return json({ error: "Writing isn't set up yet." }, 503);

    const co = await myCompany(auth);
    if (!co) return json({ error: "Set up your company first." }, 404);
    if (!co.website) return json({ error: "Add your website first." }, 400);

    const site = await readSite(co.website);
    if (!site.trim()) return json({ about: "" });

    const prompt = `Company: ${co.name}\nWebsite: ${co.website}\n--- Website text ---\n${site}\n\nWrite the About paragraph.`;
    let about: string | null = null;
    for (const model of [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS]) {
      about = await ask(model, prompt);
      if (about !== null) break;
    }
    if (about === null) return json({ error: "Couldn't write one right now." }, 502);
    return json({ about: tidy(about) });
  } catch (err) {
    console.error("company-about:", (err as Error).message);
    return json({ error: "Couldn't write one right now." }, 500);
  }
});
