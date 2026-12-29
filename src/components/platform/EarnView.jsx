import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import { callAdminApi } from "../../supabaseAdminClient";
import { Icon, PageHead, FullPage, Sheet, SheetClose, isLink, useToast, withScheme } from "./ui";
import { BankCard } from "./bank";
import EarnPost from "./EarnPost";
import { MAX_MB, pickImages, uploadEarnFile } from "./earnFiles";
import { setDevFlag, useDevFlags } from "./devFlags";

/* Earn with evolve: how it works → join the program (two quick steps,
   replaces the old website form) → welcome + guided tour → send a post in
   for approval → status → once approved, the post's own page (EarnPost.jsx,
   ?post=<id>) for links to it and screenshots of its reach.
   Opened from Settings / the account menu, not from the tabs. Rewards go to
   the bank details in bank.jsx.
   Joining and every submission go through the `creator-application` edge
   function, which emails the person and content@. Submissions live in
   public.earn_submissions and are approved in Admin → "talent pool &
   platform". `desktop` switches to the wide layout (DesktopPlatform). */

const HANDBOOK_URL = "https://drive.google.com/file/d/1sg_K9ASVaSntbK7EmgRlG1TYKCcYONBV/view?usp=sharing";

const PLATFORMS = [
  ["instagram", "Instagram"],
  ["linkedin", "LinkedIn"],
  ["youtube", "YouTube"],
];
const FORMATS_FOR = {
  instagram: [
    ["ig_post", "Post"],
    ["ig_reel", "Reel"],
  ],
  linkedin: [
    ["li_post", "Text and image post"],
    ["li_doc", "Document carousel"],
    ["li_video", "Video"],
    ["li_article", "Article or newsletter"],
  ],
  youtube: [
    ["yt_long", "Long-form video"],
    ["yt_shorts", "Shorts"],
  ],
  medium: [["md_story", "Story (article)"]],
  x: [
    ["x_post", "Post or thread"],
    ["x_media", "Media post"],
  ],
  threads: [
    ["th_text", "Text or thread"],
    ["th_media", "Carousel or video"],
  ],
  reddit: [
    ["rd_text", "Text post"],
    ["rd_image", "Image or gallery"],
    ["rd_video", "Video"],
  ],
  whatsapp: [
    ["wa_status", "Status"],
    ["wa_channel", "Channel update"],
    ["wa_group", "Group message"],
  ],
};
const FORMAT_LABEL = Object.fromEntries(Object.values(FORMATS_FOR).flat());
const PLATFORM_LABEL = Object.fromEntries(PLATFORMS);
// img: images · vid: video link (req/opt) · pdf: document · draft: draft link · text: caption
const SPEC = {
  ig_post: { img: 1, text: 1 },
  ig_reel: { vid: "req", text: 1 },
  ig_story: { img: 1, vid: "opt", text: 1 },
  li_post: { img: 1, text: 1 },
  li_doc: { pdf: 1, text: 1 },
  li_video: { vid: "req", text: 1 },
  li_article: { draft: 1, text: 1 },
  yt_long: { vid: "req", text: 1 },
  yt_shorts: { vid: "req", text: 1 },
  md_story: { draft: 1 },
  x_post: { text: 1 },
  x_media: { img: 1, vid: "opt", text: 1 },
  th_text: { text: 1 },
  th_media: { img: 1, vid: "opt", text: 1 },
  rd_text: { text: 1 },
  rd_image: { img: 1, text: 1 },
  rd_video: { vid: "req", text: 1 },
  wa_status: { img: 1, vid: "opt", text: 1 },
  wa_channel: { img: 1, vid: "opt", text: 1 },
  wa_group: { img: 1, vid: "opt", text: 1 },
};
const LIMIT = { instagram: 2200, linkedin: 3000, youtube: 5000, x: 25000, reddit: 40000 };

const STEPS = [
  ["Use it", "Try a session, review, mentorship or challenge."],
  ["Submit it", "Send us your draft for approval."],
  ["Post it", "Share it within 30 days and tag evolve."],
  ["Get paid", "Rewards land within 7 days of approval."],
];
const FAQS = [
  ["Do I need a big following?", "Nope. Small accounts with real engagement are exactly who we’re looking for."],
  ["Does my post have to be positive?", "No. Honest is the whole point."],
  ["Can I post the same thing on two platforms?", "Yes. The second post earns 50% of the base reward."],
  ["How many posts can I get paid for?", "Up to 4 a month, and one per experience per platform."],
  ["When do I get paid?", "Base rewards land within 7 days of approval."],
  ["Can evolve use my post?", "We’ll reshare it on our channels with credit. We’ll never put it in paid ads without asking you first."],
  [
    "Do I have to post regularly to be part of the program?",
    "Nope. There’s no minimum and no quota. Post when you’ve got something real to share, and skip it when you don’t.",
  ],
  [
    "I don’t post much. Can I still apply?",
    "Yes. How often you post isn’t part of how we pick creators. What matters is that you’ve actually used evolve and that what you post is your own.",
  ],
];

function Intro() {
  return (
    <>
      <div className="evx-earn-hero">
        <h3>
          Post your real evolve story.
          <br />
          Get rewarded for it.
        </h3>
        <p>
          Vouchers and cashback up to <b>₹5,000</b>.
        </p>
      </div>
      <h4>How it works</h4>
      <ol className="evx-steps">
        {STEPS.map(([b, s], i) => (
          <li key={b}>
            <i>{i + 1}</i>
            <span>
              <b>{b}</b>
              <small>{s}</small>
            </span>
          </li>
        ))}
      </ol>
      <details className="evx-faqs" open>
        <summary>FAQs</summary>
        {FAQS.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </details>
    </>
  );
}

function Handbook() {
  return (
    <button type="button" className="evx-handbook" onClick={() => window.open(HANDBOOK_URL, "_blank", "noopener,noreferrer")}>
      <Icon.download />
      Download handbook
    </button>
  );
}

/* ── joining the program (replaces the old website form) ─────────────── */
const JOIN_PLATS = [
  ["Instagram", "https://instagram.com/yourname", "instagram.com/yourname", /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*instagram\.com\/[^\s/?#][^\s]*$/i],
  ["LinkedIn", "https://linkedin.com/in/yourname", "linkedin.com/in/yourname", /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/[^\s/?#][^\s]*$/i],
  ["YouTube", "https://youtube.com/@yourchannel", "youtube.com/@yourchannel", /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be)\/[^\s/?#][^\s]*$/i],
];
const FOLLOWERS = ["Under 500", "500 to 2K", "2K to 10K", "10K to 50K", "50K+"];
const FREQUENCY = ["Rarely", "Monthly", "Weekly", "A few times a week", "Daily"];
const MAKE = ["Carousels", "Short videos", "Long videos", "Written posts", "Behind the scenes", "Tips and tutorials"];

/* a dropdown that matches the design (single or multi select) */
function Pick({ id, label, hint, options, value, onChange, multi = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const shown = multi ? (value.length ? options.filter((o) => value.includes(o)).join(", ") : "Select") : value || "Select";
  return (
    <div className="evx-dd" ref={ref}>
      <span className="evx-label" id={`${id}-l`}>
        {label} {hint && <em>{hint}</em>}
      </span>
      <button
        type="button"
        className={`evx-dd-btn${(multi ? value.length : value) ? " set" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-labelledby={`${id}-l`}
        onClick={() => setOpen((o) => !o)}
      >
        {shown}
      </button>
      {open && (
        <div className="evx-dd-menu" role={multi ? "group" : "radiogroup"} aria-labelledby={`${id}-l`}>
          {options.map((o) => {
            const on = multi ? value.includes(o) : value === o;
            return (
              <button
                key={o}
                type="button"
                role={multi ? "checkbox" : "radio"}
                aria-checked={on}
                className="evx-dd-opt"
                onClick={() => {
                  if (multi) onChange(on ? value.filter((v) => v !== o) : [...value, o]);
                  else {
                    onChange(o);
                    setOpen(false);
                  }
                }}
              >
                <i>{multi && <Icon.check />}</i>
                <span>{o}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function JoinForm({ user, desktop, testMode, onBack, onJoined }) {
  const [step, setStep] = useState(1);
  const [links, setLinks] = useState({});
  const [seen, setSeen] = useState({});
  const [followers, setFollowers] = useState("");
  const [freq, setFreq] = useState("");
  const [make, setMake] = useState([]);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first =
    String(user.name || "")
      .trim()
      .split(/\s+/)[0] || "there";

  const filled = JOIN_PLATS.filter(([n]) => (links[n] || "").trim());
  const bad = (n, re) => !!(links[n] || "").trim() && !re.test(links[n].trim());
  const ok = step === 1 ? filled.length > 0 && filled.every(([n, , , re]) => re.test(links[n].trim())) : !!(followers && freq && make.length && adult);

  async function next() {
    if (!ok || busy) return;
    if (step === 1) {
      setStep(2);
      return;
    }
    setBusy(true);
    setError("");
    if (testMode) {
      setTimeout(() => onJoined(null), 300);
      return;
    }
    const clean = Object.fromEntries(filled.map(([n]) => [n, withScheme(links[n].trim())]));
    const { data, error: err } = await supabase.functions.invoke("creator-application", {
      body: { kind: "platform_join", links: clean, followers, posting_frequency: freq, content_types: make, adult: true },
    });
    if (err || !data?.ok) {
      setBusy(false);
      setError("Couldn’t join just now. Check your connection and try again.");
      return;
    }
    onJoined(data.earn_joined_at || new Date().toISOString());
  }

  const title =
    step === 1 ? (
      <>
        <span>Hey {first},</span>let’s get to know your posting habits
      </>
    ) : (
      "Now, a bit about your content"
    );
  const sub = step === 1 ? "Two quick steps. It takes about 2 minutes." : "Rough numbers are fine. Then you’re in.";

  const body = (
    <>
      <div className="evx-join-head">
        <button type="button" className="evx-back" aria-label="Back" onClick={() => (step > 1 ? setStep(1) : onBack())}>
          <Icon.back />
        </button>
        <div className="evx-prog" role="progressbar" aria-valuemin={1} aria-valuemax={2} aria-valuenow={step}>
          <i className="on" />
          <i className={step === 2 ? "on" : ""} />
        </div>
        <span className="n">Step {step} of 2</span>
        {desktop && (
          <button type="button" className="evx-x" aria-label="Close" onClick={onBack} style={{ position: "static" }}>
            <Icon.close />
          </button>
        )}
      </div>
      <div className="evx-join-body">
        <h2 className="evx-join-title">{title}</h2>
        <p className="evx-join-sub">{sub}</p>
        {step === 1 ? (
          <fieldset className="evx-join-f">
            <legend>Where all are you active on?</legend>
            <small className="evx-note" style={{ display: "block", margin: "-4px 0 14px" }}>
              Public accounts only. Add the ones you post on.
            </small>
            {JOIN_PLATS.map(([n, ph, ex, re]) => (
              <div key={n} className="evx-join-plat">
                <label htmlFor={`evx-join-${n}`}>{n}</label>
                <input
                  id={`evx-join-${n}`}
                  className={`evx-input${seen[n] && bad(n, re) ? " bad" : ""}`}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  placeholder={ph}
                  value={links[n] || ""}
                  onChange={(e) => setLinks((l) => ({ ...l, [n]: e.target.value }))}
                  onBlur={() => setSeen((s) => ({ ...s, [n]: true }))}
                />
                {seen[n] && bad(n, re) && (
                  <p className="evx-err" role="alert" style={{ marginTop: 6 }}>
                    Add a valid {n} link, like {ex}
                  </p>
                )}
              </div>
            ))}
          </fieldset>
        ) : (
          <>
            <div className="evx-join-f">
              <Pick id="evx-fol" label="Roughly how many followers do you have?" hint="(across platforms)" options={FOLLOWERS} value={followers} onChange={setFollowers} />
            </div>
            <div className="evx-join-f">
              <Pick id="evx-freq" label="How often do you post?" options={FREQUENCY} value={freq} onChange={setFreq} />
            </div>
            <div className="evx-join-f">
              <Pick id="evx-make" label="What do you enjoy creating?" hint="Select all that apply" options={MAKE} value={make} onChange={setMake} multi />
            </div>
          </>
        )}
        {testMode && <p className="evx-note">Test mode: nothing is saved or emailed.</p>}
      </div>
      <div className="evx-cta evx-join-cta">
        {step === 2 && (
          <label className="evx-join-check">
            <button type="button" role="checkbox" aria-checked={adult} onClick={() => setAdult((a) => !a)}>
              <Icon.check />
            </button>
            <span onClick={() => setAdult((a) => !a)}>I’m 18 or older, and I’ll only share my own work.</span>
          </label>
        )}
        {error && (
          <p className="evx-err" role="alert" style={{ margin: "0 0 10px" }}>
            {error}
          </p>
        )}
        <button
          type="button"
          className="evx-btn wide"
          disabled={!ok || busy}
          onClick={next}
          data-cta={step === 1 ? "app_earn_join_continue" : "app_earn_join_submit"}
        >
          {busy ? "Joining…" : step === 1 ? "Continue" : "Start earning"}
        </button>
      </div>
    </>
  );

  if (desktop) {
    return (
      <div
        className="evx-gate evd-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Join the creator program"
        onClick={(e) => e.target === e.currentTarget && onBack()}
      >
        <div className="evx-sheet evx-join">{body}</div>
      </div>
    );
  }
  return <section className="evx-join">{body}</section>;
}

/* ── welcome + guided tour after joining ─────────────────────────────── */
const TOUR = [
  ["help", "Help is one tap away", "FAQs, the rules and the handbook all live here."],
  ["pick", "Pick a platform and format", "Choose where you’ll post, then the kind of post."],
  ["empty", "Add your content here", "The fields change with the format. You might add images, a video link, a PDF or a caption."],
  [
    "submit",
    "Send it for approval",
    "We review it within 7 days. Once it’s approved, post it within 30 days and tag evolve. Track it under Status after you submit.",
  ],
  ["nav-earn", "", ""], // words depend on the layout, see NAV_TIP
];
const NAV_TIP = {
  phone: ["Earn lives in your settings", "Open the menu on My profile any time to submit a new post or check on an old one."],
  desktop: ["Earn lives in your account menu", "Open it any time to submit a new post or check on an old one."],
};

function Tour({ onDone, desktop }) {
  const [at, setAt] = useState(0);
  const [box, setBox] = useState(null);
  const steps = TOUR.filter(([k]) => document.querySelector(`[data-tour="${k}"]`)).map((t) =>
    t[0] === "nav-earn" ? [t[0], ...NAV_TIP[desktop ? "desktop" : "phone"]] : t
  );
  const st = steps[Math.min(at, steps.length - 1)];

  useEffect(() => {
    if (!st) return onDone();
    const el = document.querySelector(`[data-tour="${st[0]}"]`);
    if (!el) return;
    const fixed = getComputedStyle(el).position === "fixed" || !!el.closest(".evx-nav, .evd-top");
    if (!fixed) el.scrollIntoView({ block: "center", behavior: "instant" });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    const t = setTimeout(measure, 40);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [at, st?.[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onDone();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onDone]);

  if (!st || !box) return <div className="evx-tour" />;
  const pad = 6;
  const below = box.top + box.height / 2 < window.innerHeight * 0.5;
  const tipW = Math.min(360, window.innerWidth - 40);
  const left = Math.max(20, Math.min(box.left + box.width / 2 - tipW / 2, window.innerWidth - tipW - 20));
  const ax = Math.max(18, Math.min(box.left + box.width / 2 - left - 7, tipW - 32));
  const last = at >= steps.length - 1;
  return (
    <div className="evx-tour" role="dialog" aria-modal="true" aria-label="Quick tour">
      <div className="evx-tour-hole" style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 }} />
      <div
        className={`evx-tour-tip ${below ? "below" : "above"}`}
        style={{
          left,
          width: tipW,
          "--ax": `${ax}px`,
          ...(below ? { top: box.top + box.height + pad + 16 } : { bottom: window.innerHeight - box.top + pad + 16 }),
        }}
      >
        <span className="c">
          {at + 1} of {steps.length}
        </span>
        <h3>{st[1]}</h3>
        <p>{st[2]}</p>
        <div className="a">
          <div className="dots">
            {steps.map((s, n) => (
              <i key={s[0]} className={n === at ? "on" : ""} />
            ))}
          </div>
          <div>
            <button type="button" className="sk" onClick={onDone}>
              Skip
            </button>
            <button type="button" className="evx-btn sm" autoFocus onClick={() => (last ? onDone() : setAt(at + 1))}>
              {last ? "Got it" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const BEFORE = [
  "Write about something you actually used on evolve.",
  "Honest beats polished. It doesn’t have to be positive.",
  "Post within 30 days of approval and tag evolve.",
];

// test panel → "Earn post": stands in for posts and the team's decision
const TEST_POST = {
  id: "test-1",
  platform: "instagram",
  format: "ig_post",
  caption: "Three things my evolve portfolio review changed. (This is a test post.)",
  image_urls: [],
  created_at: new Date(Date.now() - 3 * 864e5).toISOString(),
};
const TEST_DECISION = {
  none: { status: "review" },
  review: { status: "review" },
  approved: { status: "approved", decided_at: new Date().toISOString() },
  rejected: { status: "rejected", decided_at: new Date().toISOString(), admin_note: "Tell us a bit more about what you changed after the review." },
  declined: { status: "declined", decided_at: new Date().toISOString(), admin_note: "This post isn’t about your own experience with evolve." },
};

export default function EarnView({ user, setUser, bank, onBack, desktop = false }) {
  const dev = useDevFlags();
  const testMode = dev.earn === "out";
  const joined = dev.earn ? dev.earn === "in" : !!dev.earnPost || !!user.earn_joined_at;
  const [joining, setJoining] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [touring, setTouring] = useState(false);
  const [tab, setTab] = useState("upload");
  const [help, setHelp] = useState(false);
  const [realSubs, setRealSubs] = useState(null);
  const [realUpdates, setRealUpdates] = useState([]);
  const [testSubs, setTestSubs] = useState([]);
  const [testUpdates, setTestUpdates] = useState([]);
  const [toast, showToast] = useToast();
  const [viewing, setViewing] = useState(null); // the submission shown in a sheet
  const [params, setParams] = useSearchParams();

  const testPost = dev.earnPost;
  const subs = testPost
    ? (testSubs.length || testPost === "none" ? testSubs : [TEST_POST]).map((s) => ({ ...s, ...TEST_DECISION[testPost] }))
    : realSubs;
  const updates = testPost ? testUpdates : realUpdates;
  const postId = params.get("post");
  const post = subs?.find((s) => s.id === postId && s.status === "approved");

  async function loadSubs() {
    supabase
      .from("earn_updates")
      .select("id, submission_id, links, image_urls, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error("earn updates load error:", error.message);
        else setRealUpdates(data || []);
      });
    const { data } = await supabase.from("earn_submissions").select("id, platform, format, caption, video_url, draft_url, pdf_url, image_urls, status, admin_note, created_at, decided_at").eq("user_id", user.id).order("created_at", { ascending: false });
    setRealSubs(data || []);
  }
  useEffect(() => {
    if (joined) loadSubs();
  }, [joined]); // eslint-disable-line react-hooks/exhaustive-deps

  // test panel: "Earn welcome + tour"
  useEffect(() => {
    if (!dev.tour) return;
    if (!joined) setDevFlag("earn", "in");
    setJoining(false);
    setTab("upload");
    setWelcome(true);
  }, [dev.tour]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [joining, postId]);

  const openSub = (s) => (s.status === "approved" ? setParams({ post: s.id }) : setViewing(s));
  function closePost() {
    setTab("status");
    setParams({}, { replace: true });
  }

  function onJoined(at) {
    if (at) setUser?.((u) => (u ? { ...u, earn_joined_at: at } : u));
    else setDevFlag("earn", "in"); // test mode
    setJoining(false);
    setTab("upload");
    setTimeout(() => setWelcome(true), 350);
  }

  const helpBtn = (
    <button type="button" className="evx-iconbtn" aria-label="Help" data-tour="help" onClick={() => setHelp(true)} style={{ border: 0 }}>
      <Icon.help />
    </button>
  );

  // ── not joined yet: what it is + Join the program ──
  if (!joined) {
    if (joining && !desktop) return <JoinForm user={user} testMode={testMode} onBack={() => setJoining(false)} onJoined={onJoined} />;
    return (
      <div className="evx-earn">
        {desktop ? (
          <div className="evd-earn-intro">
            <h1>Earn with evolve</h1>
            <p className="lead">
              Post real reviews on your socials and get rewarded for it.
              <br />
              Get vouchers and cashback up to <b>₹5,000</b> for sharing what you actually got out of evolve, in your own words.
            </p>
            <Handbook />
            <div className="eyb">The process</div>
            <h2>From using evolve to getting paid</h2>
            <p className="psub">Built around one idea: your real experience, in your own words, rewarded within days.</p>
            <div className="evd-tl">
              {STEPS.map(([b, s], i) => (
                <div key={b}>
                  <b>
                    Step {i + 1} — {b}
                  </b>
                  <span>{s}</span>
                </div>
              ))}
            </div>
            <div className="eyb">Good to know</div>
            <div className="evx-faqs evd-faqs">
              {FAQS.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
            <div className="evd-pbar">
              <div>
                <b>Earn with evolve</b>
                <span>Vouchers and cashback up to ₹5,000</span>
              </div>
              <button type="button" className="evx-btn" data-cta="app_earn_join" onClick={() => setJoining(true)}>
                Join the program
              </button>
            </div>
          </div>
        ) : (
          <>
            <PageHead title="Earn with evolve" onBack={onBack} />
            <div className="evx-earn-body">
              <Intro />
            </div>
            <div className="evx-cta">
              <Handbook />
              <button type="button" className="evx-btn wide" data-cta="app_earn_join" onClick={() => setJoining(true)}>
                Join the program
              </button>
            </div>
          </>
        )}
        {joining && desktop && <JoinForm user={user} desktop testMode={testMode} onBack={() => setJoining(false)} onJoined={onJoined} />}
      </div>
    );
  }

  const sheet = viewing && <SubmissionSheet s={viewing} onClose={() => setViewing(null)} />;

  // ── one approved post ──
  if (post) {
    return (
      <div className="evx-earn">
        <EarnPost
          key={post.id}
          s={post}
          title={titleOf(post)}
          updates={updates.filter((u) => u.submission_id === post.id)}
          bank={bank}
          user={user}
          desktop={desktop}
          testMode={!!testPost}
          onBack={closePost}
          onSent={(u) => {
            (testPost ? setTestUpdates : setRealUpdates)((p) => [u, ...p]);
            showToast("Update submitted");
          }}
          onViewSubmission={() => setViewing(post)}
        />
        {sheet}
        {toast}
      </div>
    );
  }

  const tabs = (
    <div className={desktop ? "evd-tabs" : "evx-earn-tabs"} role="tablist">
      {[
        ["upload", "Upload"],
        ["status", "Status"],
      ].map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
          {l}
          {k === "status" && subs?.length ? ` (${subs.length})` : ""}
        </button>
      ))}
    </div>
  );
  const form = (
    <EarnForm
      user={user}
      desktop={desktop}
      testMode={!!testPost}
      onSent={(testRow) => {
        if (testRow) setTestSubs((p) => [testRow, ...p]);
        else loadSubs();
        setTab("status");
      }}
    />
  );
  const status = (
    <div className={desktop ? "evd-subs" : "evx-earn-body"}>
      {subs === null ? (
        <div className="evx-spin" />
      ) : subs.length === 0 ? (
        <p className="evx-empty-note">Nothing sent in yet. Your submissions and their status show up here.</p>
      ) : (
        <>
          <BankCard bank={bank} approved={subs.some((s) => s.status === "approved")} />
          {subs.map((s) => (
            <SubmissionCard key={s.id} s={s} onOpen={() => openSub(s)} />
          ))}
        </>
      )}
    </div>
  );

  return (
    <div className="evx-earn">
      {desktop ? (
        <div className="evd-ehead">
          <div>
            <h1>Earn with evolve</h1>
            <p>Share your evolve story and earn rewards.</p>
          </div>
          <button type="button" className="evd-iconbtn" data-tour="help" onClick={() => setHelp(true)}>
            <Icon.help /> Help
          </button>
        </div>
      ) : (
        <PageHead title="Earn with evolve" onBack={onBack} right={helpBtn} sub="Share your evolve story and earn rewards." />
      )}
      {tabs}
      {tab === "upload" ? (
        desktop ? (
          <div className="evd-egrid">
            <div className="evd-card">{form}</div>
            <aside className="evd-aside">
              <div className="evd-card reward">
                <h3>What you can earn</h3>
                <big>Up to ₹5,000</big>
                <p>Vouchers and cashback. Rewards land within 7 days of approval.</p>
              </div>
              <div className="evd-card">
                <h3>Before you submit</h3>
                <ul>
                  {BEFORE.map((b) => (
                    <li key={b}>
                      <i>
                        <Icon.check />
                      </i>
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="evd-card links">
                <a href={HANDBOOK_URL} target="_blank" rel="noopener noreferrer">
                  <span>Download handbook</span>
                  <span>↓</span>
                </a>
                <a href="mailto:content@evolvedesign.academy">
                  <span>Contact us</span>
                  <span>→</span>
                </a>
              </div>
            </aside>
          </div>
        ) : (
          form
        )
      ) : (
        status
      )}
      {sheet}

      {help && (
        <FullPage title="Help" onBack={() => setHelp(false)}>
          <Intro />
          <a className="evx-item" href="mailto:content@evolvedesign.academy" style={{ marginTop: 8 }}>
            <span className="tx">
              <b>Contact us</b>
              <small>content@evolvedesign.academy</small>
            </span>
          </a>
          <Handbook />
        </FullPage>
      )}

      {welcome && (
        <Sheet onClose={() => setWelcome(false)} label="You’re in the creator program">
          <div style={{ textAlign: "center" }}>
            <span className="evx-badge" style={{ margin: "8px auto 18px" }}>
              <Icon.check style={{ strokeWidth: 2.8 }} />
            </span>
            <h2>You’re in the creator program</h2>
            <p className="evx-note" style={{ fontSize: 15, lineHeight: "22px", margin: "0 auto 22px", maxWidth: 320, color: "#cfcfcf" }}>
              Thanks for sharing a bit about your content. Here’s a quick look around before your first post.
            </p>
            <button
              type="button"
              className="evx-btn wide"
              autoFocus
              onClick={() => {
                setWelcome(false);
                setTimeout(() => setTouring(true), 250);
              }}
            >
              Show me around
            </button>
            <button type="button" className="evx-ghost" onClick={() => setWelcome(false)}>
              Skip for now
            </button>
          </div>
        </Sheet>
      )}
      {touring && (
        <Tour
          desktop={desktop}
          onDone={() => {
            setTouring(false);
            window.scrollTo(0, 0);
          }}
        />
      )}
    </div>
  );
}

const STATUS_LABEL = { review: "Under review", approved: "Approved", rejected: "Needs changes", declined: "Not approved" };

const titleOf = (s) => `${PLATFORM_LABEL[s.platform] || s.platform} · ${FORMAT_LABEL[s.format] || s.format}`;
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function SubmissionCard({ s, onOpen }) {
  const title = titleOf(s);
  return (
    <button type="button" className="evx-subcard" onClick={onOpen} aria-label={`Open ${title}`}>
      <span className="ph">{s.image_urls?.[0] ? <img src={s.image_urls[0]} alt="" /> : (PLATFORM_LABEL[s.platform] || "?")[0]}</span>
      <span className="tx">
        <b>{title}</b>
        <small>Sent {dayOf(s.created_at)}</small>
        <em>
          <i className={`evx-dot ${s.status}`} style={{ width: 6, height: 6, flexBasis: 6 }} />
          {s.status === "approved" && s.decided_at ? `Approved on ${dayOf(s.decided_at)}` : STATUS_LABEL[s.status] || s.status}
        </em>
        {s.status === "approved" && <small>Add your post link and its reach</small>}
      </span>
      <Icon.chev className="go" />
    </button>
  );
}

/** Everything they sent in, plus our note. */
function SubmissionSheet({ s, onClose }) {
  const when = dayOf(s.created_at);
  const title = titleOf(s);
  const links = [
    ["Video", s.video_url],
    ["Draft", s.draft_url],
    ["PDF", s.pdf_url]
  ].filter(([, v]) => v);
  return (
    <Sheet onClose={onClose} label={title} className="evx-subview">
      <SheetClose onClick={onClose} />
      <p className="k">Your submission</p>
      <h2>{title}</h2>
      <p className="meta">
        <em className={`st ${s.status}`}>
          <i />
          {STATUS_LABEL[s.status] || s.status}
        </em>
        Sent {when}
      </p>
      {s.admin_note && (
        <div className="sec">
          <small>{{ approved: "Note from evolve", declined: "Why it wasn’t approved" }[s.status] || "What to change"}</small>
          <p className="note">{s.admin_note}</p>
        </div>
      )}
      {s.image_urls?.length > 0 && (
        <div className="sec">
          <small>Images</small>
          <div className="imgs">
            {s.image_urls.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                <img src={u} alt={`Image ${i + 1}`} />
                <b>{i + 1}</b>
              </a>
            ))}
          </div>
        </div>
      )}
      {links.map(([k, v]) => (
        <div key={k} className="sec">
          <small>{k}</small>
          <a href={v} target="_blank" rel="noopener noreferrer">
            {v}
          </a>
        </div>
      ))}
      {s.caption && (
        <div className="sec">
          <small>Caption or post text</small>
          <p className="cap">{s.caption}</p>
        </div>
      )}
      <button type="button" className="evx-btn wide" style={{ marginTop: 8 }} onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}

function EarnForm({ user, onSent, desktop = false, testMode = false }) {
  const [platform, setPlatform] = useState("");
  const [format, setFormat] = useState("");
  const [images, setImages] = useState([]); // { file, url }
  const [video, setVideo] = useState("");
  const [draft, setDraft] = useState("");
  const [pdf, setPdf] = useState(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const spec = SPEC[format] || {};
  const limit = LIMIT[platform] || Infinity;
  const maxImages = platform === "x" ? 4 : 20;
  const ready =
    !!platform &&
    !!format &&
    (!spec.img || images.length <= maxImages) &&
    (!spec.vid || (spec.vid === "opt" && !video.trim()) || isLink(video)) &&
    (!spec.pdf || !!pdf) &&
    (!spec.draft || isLink(draft)) &&
    (!spec.text || (!!caption.trim() && caption.length <= limit));

  function reset() {
    setFormat("");
    setImages([]);
    setVideo("");
    setDraft("");
    setPdf(null);
    setCaption("");
    setError("");
  }

  function addImages(files) {
    const { ok, error: e } = pickImages(files);
    setError(e);
    setImages((prev) => [...prev, ...ok.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, maxImages));
  }

  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    if (testMode) {
      const row = { id: `test-${Date.now()}`, platform, format, caption: caption.trim(), image_urls: images.map((im) => im.url), created_at: new Date().toISOString() };
      setPlatform("");
      reset();
      onSent(row);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const image_urls = spec.img ? await Promise.all(images.map((im) => uploadEarnFile(user.id, im.file, "img"))) : [];
      const pdf_url = spec.pdf && pdf ? await uploadEarnFile(user.id, pdf, "doc") : null;
      const { data: row, error: insErr } = await supabase
        .from("earn_submissions")
        .insert({
          user_id: user.id,
          platform,
          format,
          caption: spec.text ? caption.trim() : null,
          video_url: spec.vid && video.trim() ? withScheme(video.trim()) : null,
          draft_url: spec.draft ? withScheme(draft.trim()) : null,
          pdf_url,
          image_urls: image_urls.filter(Boolean),
        })
        .select("id")
        .single();
      if (insErr) throw new Error(insErr.message);
      // emails the person + content@ (best-effort: the row is already in)
      supabase.functions
        .invoke("creator-application", {
          body: { kind: "submission", submission_id: row.id, platform_label: PLATFORM_LABEL[platform], format_label: FORMAT_LABEL[format] },
        })
        .catch(() => {});
      // and the team's Discord channel, just as best-effort
      callAdminApi({ op: "earn_notify", kind: "submission", id: row.id }).then((r) => r.error && console.warn("earn notify:", r.error.message));
      setPlatform("");
      reset();
      onSent();
    } catch (err) {
      setError(err.message || "Couldn't send that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={desktop ? "evd-eform" : "evx-earn-body"}
      onSubmit={submit}
      noValidate
      style={desktop ? undefined : { display: "flex", flexDirection: "column", flex: 1, paddingBottom: 0 }}
    >
      <div data-tour="pick" className="evx-pickrow">
        <div>
          <label className="evx-label" htmlFor="evx-earn-platform">
            Platform
          </label>
          <select
            id="evx-earn-platform"
            className="evx-input"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value);
              reset();
              const only = FORMATS_FOR[e.target.value];
              if (only?.length === 1) setFormat(only[0][0]);
            }}
          >
            <option value="">Select a platform</option>
            {PLATFORMS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="evx-label" htmlFor="evx-earn-format">
            Format
          </label>
          <select id="evx-earn-format" className="evx-input" value={format} disabled={!platform} onChange={(e) => setFormat(e.target.value)}>
            <option value="">{platform ? "Select a format" : "Pick a platform first"}</option>
            {(FORMATS_FOR[platform] || []).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!format ? (
        <p className="evx-empty-note" data-tour="empty" style={{ marginTop: 22 }}>
          Pick a platform and format to add your content.
        </p>
      ) : (
        <>
          {spec.img && (
            <>
              <label className="evx-label">
                Images <em>Optional · up to {maxImages}</em>
              </label>
              <label className="evx-drop">
                <Icon.upload />
                Add images
                <small>JPG or PNG, up to {MAX_MB} MB each</small>
                <input type="file" accept="image/jpeg,image/png" multiple onChange={(e) => e.target.files?.length && addImages(e.target.files)} />
              </label>
              {images.length > 0 && (
                <div className="evx-thumbs">
                  {images.map((im, i) => (
                    <span key={im.url}>
                      <img src={im.url} alt={`Image ${i + 1}`} />
                      <button type="button" aria-label={`Remove image ${i + 1}`} onClick={() => setImages((p) => p.filter((_, j) => j !== i))}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
          {spec.vid && (
            <>
              <label className="evx-label" htmlFor="evx-earn-video">
                Video link {spec.vid === "opt" && <em>Optional</em>}
              </label>
              <input
                id="evx-earn-video"
                type="url"
                className="evx-input"
                placeholder="YouTube or Google Drive link"
                value={video}
                onChange={(e) => setVideo(e.target.value)}
              />
            </>
          )}
          {spec.pdf && (
            <>
              <label className="evx-label">Document</label>
              <label className="evx-drop">
                <Icon.upload />
                {pdf ? pdf.name : "Upload your PDF"}
                <small>PDF up to {MAX_MB} MB</small>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && f.size <= MAX_MB * 1024 * 1024) setPdf(f);
                    else if (f) setError(`That PDF is over ${MAX_MB} MB.`);
                  }}
                />
              </label>
            </>
          )}
          {spec.draft && (
            <>
              <label className="evx-label" htmlFor="evx-earn-draft">
                Draft link
              </label>
              <input
                id="evx-earn-draft"
                type="url"
                className="evx-input"
                placeholder="Google Doc, Notion or Medium draft"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </>
          )}
          {spec.text && (
            <>
              <label className="evx-label" htmlFor="evx-earn-caption">
                Caption or post text
              </label>
              <textarea
                id="evx-earn-caption"
                className="evx-input"
                style={{ minHeight: 140 }}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="What you plan to post"
              />
              {Number.isFinite(limit) && (
                <span className={`evx-count${caption.length > limit ? " over" : ""}`}>
                  {caption.length.toLocaleString("en-US")} / {limit.toLocaleString("en-US")}
                </span>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p className="evx-err" role="alert">
          {error}
        </p>
      )}
      <div className={desktop ? "evd-sbar" : "evx-cta"} style={desktop ? undefined : { margin: "auto -20px 0" }}>
        {(format || desktop) && (
          <p className="evx-note" style={desktop ? { margin: 0 } : { textAlign: "center", margin: "0 0 8px" }}>
            We’ll review it within 7 days. Tag evolve when you post.
          </p>
        )}
        <button type="submit" className={`evx-btn${desktop ? "" : " wide"}`} data-tour="submit" disabled={!ready || busy}>
          {busy ? "Sending…" : "Submit for approval"}
        </button>
      </div>
    </form>
  );
}
