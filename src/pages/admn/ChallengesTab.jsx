import { useEffect, useState } from "react";
import { supabaseAdmin } from "../../supabaseAdminClient";

/* Admin → "challenges": everything on /challenges and /challenges/:slug.
   Table: supabase/migrations/challenges.sql. Every challenge has the same
   structure; the fields below are the keys listed in src/lib/challenges.js.
   Moving one to "past" swaps its page for the winners and awards. */

const Y = "#FFD007";
const inputStyle = { backgroundColor: "#0d0d0d", border: "1px solid #262626" };
const card = { backgroundColor: "#111", border: "1px solid #262626" };
const muted = { color: "#888" };
const BUCKET = "challenge-images";

const STATUSES = [
  ["draft", "Draft", "Only visible here"],
  ["coming_soon", "Coming soon", "In Upcoming, no page to open yet"],
  ["live", "Live", "In Upcoming, with its full page"],
  ["past", "Past", "In Past, page shows winners and awards"]
];
const STATUS_COLOR = { draft: "#888", coming_soon: "#A35BFB", live: "#22c55e", past: Y };

const EMPTY = { slug: "", title: "", blurb: "", cover_url: "", starts_on: "", status: "draft", content: {} };

const slugify = (t) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function Field({ label, hint, area, value, onChange, ...rest }) {
  const props = {
    value: value || "",
    onChange: (e) => onChange(e.target.value),
    className: "w-full rounded-lg px-3 py-2 text-sm text-white outline-none",
    style: inputStyle,
    ...rest
  };
  return (
    <label className="block">
      <span className="text-xs font-semibold mb-1 block" style={muted}>
        {label}
      </span>
      {area ? <textarea rows={3} {...props} /> : <input {...props} />}
      {hint && (
        <span className="text-[11px] mt-1 block" style={{ color: "#666" }}>
          {hint}
        </span>
      )}
    </label>
  );
}

/** At most 1600px, re-encoded as WebP; the original if that isn't smaller. */
function shrink(file) {
  return new Promise((resolve) => {
    const keep = () => resolve({ blob: file, ext: file.name.split(".").pop().toLowerCase() });
    if (file.type === "image/svg+xml" || file.type === "image/gif") return keep();
    // data: URL, because the site's img-src rule blocks blob: URLs
    const reader = new FileReader();
    reader.onerror = keep;
    reader.onload = () => {
      const img = new Image();
      img.onerror = keep;
      img.onload = () => {
        const s = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * s);
        canvas.height = Math.round(img.height * s);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (b) => (b && b.type === "image/webp" && b.size < file.size ? resolve({ blob: b, ext: "webp" }) : keep()),
          "image/webp",
          0.85
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function ImageField({ label, hint, value, onChange, onBusy }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file) {
    if (!file) return;
    setBusy(true);
    onBusy(1);
    setError("");
    try {
      const { blob, ext } = await shrink(file);
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error: err } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(path, blob, { cacheControl: "31536000", contentType: blob.type });
      if (err) setError(err.message);
      else onChange(supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
    } finally {
      setBusy(false);
      onBusy(-1);
    }
  }

  return (
    <div>
      <span className="text-xs font-semibold mb-1 block" style={muted}>
        {label}
      </span>
      <div className="flex items-center gap-3 flex-wrap">
        {value && <img src={value} alt="" className="w-14 h-14 rounded-lg object-cover" style={{ border: "1px solid #262626" }} />}
        <input
          type="file"
          accept="image/*"
          aria-label={label}
          disabled={busy}
          className="text-xs text-white max-w-[220px]"
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {busy && <span className="text-xs" style={muted}>uploading…</span>}
        {value && !busy && (
          <button type="button" className="text-xs underline" style={{ color: "#ef4444" }} onClick={() => onChange("")}>
            remove
          </button>
        )}
      </div>
      {hint && (
        <span className="text-[11px] mt-1 block" style={{ color: "#666" }}>
          {hint}
        </span>
      )}
      {error && <p className="text-xs mt-1 text-red-400">{error}</p>}
    </div>
  );
}

/** A list of small forms: add, remove, reorder. */
function Repeater({ title, noun, fields, items = [], onChange, onBusy, max }) {
  // `edit` always works on the newest list, so a finished upload can't undo typing
  const edit = (fn) => onChange((cur) => fn([...(cur || [])]));
  const swap = (i, j) =>
    edit((l) => {
      [l[i], l[j]] = [l[j], l[i]];
      return l;
    });
  const small = "text-xs rounded-md px-2 py-1 disabled:opacity-30";
  const smallStyle = { border: "1px solid #333", color: "#aaa" };
  return (
    <div>
      <p className="text-sm font-bold text-white mb-2">{title}</p>
      <div className="flex flex-col gap-3">
        {items.map((item, i) => (
          <div key={item._k || i} className="rounded-xl p-4" style={{ border: "1px solid #262626" }}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold" style={{ color: Y }}>
                {noun} {i + 1}
              </span>
              <span className="flex gap-1.5">
                <button type="button" className={small} style={smallStyle} disabled={i === 0} aria-label={`Move ${noun} ${i + 1} up`} onClick={() => swap(i, i - 1)}>
                  ↑
                </button>
                <button type="button" className={small} style={smallStyle} disabled={i === items.length - 1} aria-label={`Move ${noun} ${i + 1} down`} onClick={() => swap(i, i + 1)}>
                  ↓
                </button>
                <button type="button" className={small} style={{ border: "1px solid #ef444455", color: "#ef4444" }} onClick={() => edit((l) => l.filter((_, k) => k !== i))}>
                  remove
                </button>
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {fields.map(({ key, type, wide, ...f }) => {
                const set = (v) => edit((l) => l.map((x) => (x._k === item._k ? { ...x, [key]: v } : x)));
                return (
                  <div key={key} className={wide ? "md:col-span-2" : ""}>
                    {type === "image" ? (
                      <ImageField {...f} value={item[key]} onChange={set} onBusy={onBusy} />
                    ) : (
                      <Field {...f} area={type === "area"} value={item[key]} onChange={set} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {(!max || items.length < max) && (
        <button
          type="button"
          className="text-xs font-bold rounded-lg px-3 py-2 mt-3"
          style={{ border: `1px solid ${Y}66`, color: Y }}
          onClick={() => edit((l) => [...l, { _k: crypto.randomUUID() }])}
        >
          + add {noun}
        </button>
      )}
    </div>
  );
}

function Block({ title, note, open, children }) {
  return (
    <details open={open} className="rounded-2xl p-5" style={card}>
      <summary className="text-white font-bold text-base cursor-pointer">{title}</summary>
      {note && (
        <p className="text-xs mt-1" style={muted}>
          {note}
        </p>
      )}
      <div className="flex flex-col gap-5 mt-4">{children}</div>
    </details>
  );
}

const LISTS = ["examples", "timeline", "steps", "faqs", "winners", "awards"];

// list items carry a temporary _k (React key) while they're being edited
const withKeys = (content = {}) => ({
  ...content,
  ...Object.fromEntries(LISTS.map((k) => [k, (content[k] || []).map((x) => ({ ...x, _k: crypto.randomUUID() }))]))
});
const isFilled = (x) => Object.entries(x).some(([k, v]) => k !== "_k" && String(v || "").trim());
const withoutKeys = (content) => ({
  ...content,
  ...Object.fromEntries(LISTS.map((k) => [k, (content[k] || []).filter(isFilled).map(({ _k, ...x }) => x)]))
});

function ChallengeForm({ initial, onSaved, onCancel }) {
  const [f, setF] = useState(() => ({ ...initial, content: withKeys(initial.content) }));
  const [slugTouched, setSlugTouched] = useState(!!initial.id);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [error, setError] = useState("");

  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const setC = (k) => (v) =>
    setF((x) => ({ ...x, content: { ...x.content, [k]: typeof v === "function" ? v(x.content[k]) : v } }));
  const onBusy = (n) => setUploads((u) => u + n);
  const text = (key, label, rest = {}) => <Field label={label} value={f.content[key]} onChange={setC(key)} {...rest} />;
  const list = (key, props) => <Repeater items={f.content[key]} onChange={setC(key)} onBusy={onBusy} {...props} />;
  const past = f.status === "past";

  async function save(e) {
    e.preventDefault();
    const row = {
      title: f.title.trim(),
      slug: slugify(f.slug || f.title),
      blurb: (f.blurb || "").trim(),
      cover_url: f.cover_url || null,
      starts_on: f.starts_on,
      status: f.status,
      content: withoutKeys(f.content),
      updated_at: new Date().toISOString()
    };
    if (!row.title || !row.slug) return setError("Add a title first.");
    if (!row.starts_on) return setError("Pick a start date. It decides the month shown and the order.");
    setSaving(true);
    setError("");
    const { error: err } = initial.id
      ? await supabaseAdmin.from("challenges").update(row).eq("id", initial.id)
      : await supabaseAdmin.from("challenges").insert(row);
    setSaving(false);
    if (err) return setError(/duplicate|unique/i.test(err.message) ? `Another challenge already uses the link "${row.slug}".` : err.message);
    onSaved();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 pb-24">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-white font-bold text-lg">{initial.id ? `Edit ${initial.title}` : "New challenge"}</h2>
        <button type="button" onClick={onCancel} className="text-sm underline" style={muted}>
          back to all challenges
        </button>
      </div>

      <Block title="Basics" note="The card on the challenges page." open>
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Title *"
            value={f.title}
            onChange={(v) => setF((x) => ({ ...x, title: v, slug: slugTouched ? x.slug : slugify(v) }))}
          />
          <Field
            label="Link *"
            value={f.slug}
            hint={`/challenges/${slugify(f.slug || f.title) || "…"}`}
            onChange={(v) => {
              setSlugTouched(true);
              set("slug")(v);
            }}
          />
          <Field label="Start date *" type="date" value={f.starts_on} onChange={set("starts_on")} hint="Shown as month and year; also sets the order." />
          <label className="block">
            <span className="text-xs font-semibold mb-1 block" style={muted}>
              Status
            </span>
            <select value={f.status} onChange={(e) => set("status")(e.target.value)} className="w-full rounded-lg px-3 py-2 text-sm text-white outline-none" style={inputStyle}>
              {STATUSES.map(([v, l, h]) => (
                <option key={v} value={v}>
                  {l}: {h}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Field label="Short description" area value={f.blurb} onChange={set("blurb")} />
        <ImageField label="Card picture" hint="About 6:5, for example 1200 × 1000." value={f.cover_url} onChange={set("cover_url")} onBusy={onBusy} />
      </Block>

      <Block title="Top of the page" open>
        <div className="grid gap-4 md:grid-cols-2">
          {text("hero_title", "Heading", { placeholder: f.title || "Colour theory challenge" })}
          {text("date_label", "Dates", { placeholder: "Feb 1–28th 2027" })}
        </div>
        {text("hero_subtitle", "Line under the heading", { placeholder: "24 prompts, 1 month, win prizes over ₹50k" })}
      </Block>

      <Block title="About and examples" open={!past}>
        {text("about", "About the challenge", { area: true, rows: 6, hint: "Leave an empty line between paragraphs." })}
        {text("example_prompt", "Example prompt", { placeholder: "Show happiness through complementary colours" })}
        {list("examples", {
          title: "Example submissions",
          noun: "example",
          fields: [
            { key: "image_url", type: "image", label: "Picture", hint: "Cropped to 9:7." },
            { key: "alt", label: "Describe the picture (for screen readers)" },
            { key: "text", type: "area", label: "Why it works", wide: true },
            { key: "colors", label: "Colours", placeholder: "#F2A516, #7FB2F0" },
            { key: "credit", label: "Credit" },
            { key: "credit_url", label: "Credit link", placeholder: "https://" }
          ]
        })}
      </Block>

      <Block title="Timeline and steps" open={!past}>
        {list("timeline", {
          title: "Timeline",
          noun: "date",
          fields: [
            { key: "date", label: "Date", placeholder: "28 Jan 2027" },
            { key: "title", label: "What happens" },
            { key: "text", label: "Details", wide: true }
          ]
        })}
        {list("steps", {
          title: "Registration and submission",
          noun: "step",
          fields: [
            { key: "title", label: "Step" },
            { key: "text", label: "Details" }
          ]
        })}
        {text("tip", "Tip", { hint: "“Tip:” is added for you." })}
        {text("ticker", "Moving banner", { placeholder: "Challenge starts on 1st Feb 2027" })}
      </Block>

      <Block title="Questions and closing" open={!past}>
        {list("faqs", {
          title: "Good to know",
          noun: "question",
          fields: [
            { key: "q", label: "Question", wide: true },
            { key: "a", type: "area", label: "Answer", wide: true }
          ]
        })}
        <div className="grid gap-4 md:grid-cols-2">
          {text("closing_title", "Closing heading", { placeholder: "See you on 1 Feb." })}
          {text("closing_text", "Closing line")}
          {text("button_label", "Button text (optional)", { placeholder: "Sign up on evolve" })}
          {text("button_url", "Button link", { placeholder: "/signin or https://" })}
        </div>
      </Block>

      <Block title="Results" note="Shown once the status is Past. You can fill it in before that." open={past}>
        {text("recap_about", "What it was about", { area: true })}
        {text("sponsors", "Sponsors", { placeholder: "Fontfabric, presenting partner." })}
        {text("winners_text", "Line above the winners")}
        {list("winners", {
          title: "Winners, first place first",
          noun: "winner",
          fields: [
            { key: "name", label: "Name" },
            { key: "note", label: "Line under the name", placeholder: "First place · strongest whole series" },
            { key: "image_1", type: "image", label: "Work 1 (square)" },
            { key: "image_2", type: "image", label: "Work 2 (square)" },
            { key: "image_3", type: "image", label: "Work 3 (square)" },
            { key: "link", label: "Link to the full series", placeholder: "/typetober or https://" }
          ]
        })}
        {list("awards", {
          title: "Best of awards",
          noun: "award",
          fields: [
            { key: "award", label: "Award" },
            { key: "winner", label: "Winner" }
          ]
        })}
        <div className="grid gap-4 md:grid-cols-2">
          {text("gallery_url", "Link to all submissions", { placeholder: "/typetober or https://", hint: "Empty hides “See every submission”." })}
          {text("gallery_text", "Line above that button")}
        </div>
      </Block>

      <div className="fixed bottom-0 left-[var(--admin-nav,0px)] right-0 z-30 px-6 py-3 flex items-center justify-end gap-3" style={{ background: "#0a0a0aee", borderTop: "1px solid #262626" }}>
        {error && (
          <p className="text-sm text-red-400 mr-auto" role="alert">
            {error}
          </p>
        )}
        <button type="button" onClick={onCancel} className="text-sm rounded-lg px-4 py-2" style={{ color: "#aaa" }}>
          Cancel
        </button>
        <button type="submit" disabled={saving || uploads > 0} className="text-sm font-bold rounded-lg px-5 py-2 disabled:opacity-50" style={{ background: Y, color: "#000" }}>
          {uploads > 0 ? "Uploading…" : saving ? "Saving…" : "Save challenge"}
        </button>
      </div>
    </form>
  );
}

export default function ChallengesTab() {
  const [rows, setRows] = useState(null);
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data, error } = await supabaseAdmin.from("challenges").select("*").order("starts_on", { ascending: false });
    setMsg(error ? `Couldn't load challenges: ${error.message}. Has supabase/migrations/challenges.sql been run?` : "");
    setRows(data || []);
  }
  useEffect(() => {
    load();
  }, []);

  async function remove(c) {
    if (!window.confirm(`Delete "${c.title}" and its page? This can't be undone.`)) return;
    const { error } = await supabaseAdmin.from("challenges").delete().eq("id", c.id);
    if (error) return setMsg(error.message);
    load();
  }

  if (editing)
    return (
      <ChallengeForm
        initial={editing}
        onCancel={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    );

  const btn = "text-xs font-bold rounded-lg px-3 py-2";
  return (
    <section className="rounded-2xl p-5" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-white font-bold text-base">Challenges</h2>
          <p className="text-xs mt-1" style={muted}>
            Everything on the website’s challenges page. When one ends, set it to Past and add the winners.
          </p>
        </div>
        <button type="button" className={btn} style={{ background: Y, color: "#000" }} onClick={() => setEditing(EMPTY)}>
          + new challenge
        </button>
      </div>
      {msg && <p className="text-xs text-red-400 mb-3">{msg}</p>}
      {rows === null ? (
        <p className="text-xs" style={muted}>loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-xs" style={muted}>no challenges yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((c) => (
            <div key={c.id} className="rounded-xl p-4 flex flex-wrap items-center gap-4" style={inputStyle}>
              {c.cover_url && <img src={c.cover_url} alt="" className="w-16 h-14 rounded-lg object-cover" />}
              <div className="flex-1 min-w-[180px]">
                <p className="text-white text-sm font-bold">
                  {c.title}
                  <span className="text-[10px] font-bold uppercase rounded-full px-2 py-0.5 ml-2" style={{ background: `${STATUS_COLOR[c.status]}22`, color: STATUS_COLOR[c.status] }}>
                    {STATUSES.find(([v]) => v === c.status)?.[1]}
                  </span>
                </p>
                <p className="text-xs mt-1" style={muted}>
                  starts {c.starts_on} · /challenges/{c.slug}
                </p>
              </div>
              <div className="flex gap-2">
                {c.status !== "draft" && (
                  <a href={`/challenges/${c.slug}`} target="_blank" rel="noopener noreferrer" className={btn} style={{ border: "1px solid #333", color: "#aaa" }}>
                    view ↗
                  </a>
                )}
                <button type="button" className={btn} style={{ background: `${Y}22`, color: Y }} onClick={() => setEditing(c)}>
                  edit
                </button>
                <button type="button" className={btn} style={{ background: "#ef444422", color: "#ef4444" }} onClick={() => remove(c)}>
                  delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
