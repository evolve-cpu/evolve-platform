import { useState, useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import SEO from "../components/SEO";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../supabaseClient";
import { signin_left_pannel } from "../assets/images/Nav";

/* ══════════════════════════════════════════════════════════════════════════
   CreatorApplication — "Earn with evolve" creator program form
   (/earn-with-evolve/apply). Same layout + field language as
   BecomeAReviewer. Submits to the `creator-application` Supabase edge
   function, which stores the row and emails both the applicant and
   content@evolvedesign.academy.
══════════════════════════════════════════════════════════════════════════ */

// the global site nav (rendered by AppLayout) is fixed at 56px tall
const NAV_HEIGHT = 56;

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTHER = "Other";

const DESCRIBES_OPTIONS = [
  "Design student",
  "Recent design graduate",
  "Working designer",
  "Design educator / faculty",
  OTHER
];

const PLATFORM_OPTIONS = ["Instagram", "LinkedIn", "YouTube", OTHER];

const FOLLOWER_OPTIONS = [
  "Under 500",
  "500 - 1,000",
  "1,000 - 5,000",
  "5,000 - 10,000",
  "10,000 - 25,000",
  "25,000+"
];

const FREQUENCY_OPTIONS = [
  "Several times a week",
  "Once a week",
  "2–3 times a month",
  "Once a month",
  "Occasionally"
];

const PRIMARY_FOLLOWER_OPTIONS = [
  "Design students",
  "Working designers",
  "Design professionals / industry leaders",
  "College faculty / educators",
  "General audience"
];

const USED_ON_EVOLVE_OPTIONS = [
  "Community",
  "Platform subscription / features",
  "Profile verification / portfolio review",
  "Core mentorship",
  "Mentorship + job assistance",
  "Webinars / AMAs",
  "Community activities",
  "Challenges / competitions"
];

const CONTENT_TYPE_OPTIONS = [
  "Reels / short-form videos",
  "Carousels / static posts",
  "Written posts / storytelling",
  "Long-form videos",
  "A mix of formats"
];

const THEME_OPTIONS = [
  "Reality check — webinars, AMAs and industry insights",
  "Getting hired — portfolios, profile verification and job assistance",
  "Mentorship — learning and growing with industry professionals",
  "Your people — community and networking",
  "Skills on show — challenges and competitions"
];

/* ─── icons ───────────────────────────────────────────────────────────────── */
function SuccessIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="9" stroke="#16a34a" strokeWidth="1.5" />
      <path
        d="M6 10.5l2.5 2.5L14 7"
        stroke="#16a34a"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="9" stroke="#dc2626" strokeWidth="1.5" />
      <path d="M10 6v5" stroke="#dc2626" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="10" cy="13.5" r="1" fill="#dc2626" />
    </svg>
  );
}

function RightArrowIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12H19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 5L19 12L12 19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ─── field pieces (module scope — never remounted on re-render) ──────────── */
const borderFor = (touched, valid) =>
  !touched ? "border-black" : valid ? "border-green-600" : "border-red-600";

function FieldLabel({ children, required = true, id }) {
  return (
    <label id={id} className="text-sm font-semibold text-black">
      {children} {required && <span className="text-red-600">*</span>}
    </label>
  );
}

function TextField({
  label,
  value,
  onChange,
  onBlur,
  touched,
  valid,
  placeholder,
  type = "text",
  required = true,
  multiline = false,
  inputMode
}) {
  const showState = touched && (required || value.trim());
  const cls = `w-full rounded-2xl px-4 py-3 md:py-3.5 bg-transparent border-2 ${borderFor(
    showState,
    valid
  )} placeholder-black/50 font-bold text-black outline-none text-[15px] md:text-[16px] pr-10 transition-colors`;
  return (
    <div className="flex flex-col gap-2">
      <FieldLabel required={required}>{label}</FieldLabel>
      <div className="relative">
        {multiline ? (
          <textarea
            rows={3}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            placeholder={placeholder}
            className={`${cls} resize-y`}
          />
        ) : (
          <input
            type={type}
            inputMode={inputMode}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            placeholder={placeholder}
            className={cls}
          />
        )}
        {showState && (
          <span
            className={`absolute right-3.5 ${
              multiline ? "top-4" : "top-1/2 -translate-y-1/2"
            }`}
          >
            {valid ? <SuccessIcon /> : <ErrorIcon />}
          </span>
        )}
      </div>
    </div>
  );
}

/* Radio (single) or checkbox (multi) group, drawn as bordered option rows.
   With `dropdown`, the rows sit in a panel that opens from a select-style
   trigger. An "Other" option reveals a free-text input. */
function ChoiceGroup({
  name,
  label,
  options,
  multiple = false,
  value,
  onChange,
  otherText,
  onOtherText,
  touched,
  valid,
  hint,
  dropdown = false
}) {
  // the form is rendered twice (desktop + mobile), so ids must be per-instance
  const uid = useId();
  const labelId = `${uid}-label`;
  const valueId = `${uid}-value`;
  const panelId = `${uid}-panel`;
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const onPanelKeyDown = (e) => {
    // Enter would otherwise submit the whole form from inside the panel
    if (e.key === "Escape" || e.key === "Enter") {
      e.preventDefault();
      closeToTrigger();
    }
  };

  const isChecked = (opt) => (multiple ? value.includes(opt) : value === opt);
  const toggle = (opt) => {
    if (!multiple) return onChange(opt);
    onChange(isChecked(opt) ? value.filter((v) => v !== opt) : [...value, opt]);
  };
  const otherOn = isChecked(OTHER);
  const selected = multiple ? value : value ? [value] : [];

  const rows = options.map((opt) => {
    const checked = isChecked(opt);
    return (
      <label
        key={opt}
        // a real pointer click picks and closes; arrow keys (detail 0) only move
        onClick={(e) => {
          if (!dropdown || multiple || e.detail === 0) return;
          // select here: closing unmounts the radio before its own change fires
          e.preventDefault();
          toggle(opt);
          closeToTrigger();
        }}
        className={`relative flex items-start gap-3 rounded-xl px-3 py-2.5 cursor-pointer transition-colors ${
          checked ? "bg-black/10" : "hover:bg-black/5"
        }`}
      >
        <input
          type={multiple ? "checkbox" : "radio"}
          name={name}
          value={opt}
          checked={checked}
          onChange={() => toggle(opt)}
          className="sr-only peer"
        />
        <span
          aria-hidden="true"
          className={`mt-0.5 flex-none w-5 h-5 border-2 border-black flex items-center justify-center peer-focus-visible:ring-2 peer-focus-visible:ring-black peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-evolve-yellow ${
            multiple ? "rounded-md" : "rounded-full"
          } ${checked ? "bg-black" : ""}`}
        >
          {checked &&
            (multiple ? (
              <svg width="12" height="12" viewBox="0 0 20 20" fill="none">
                <path
                  d="M4 10.5l4 4L16 6"
                  stroke="#FFD007"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span className="w-2 h-2 rounded-full bg-evolve-yellow" />
            ))}
        </span>
        <span className="font-bold text-black text-[15px] md:text-[16px] leading-snug">
          {opt}
        </span>
      </label>
    );
  });

  const otherInput = otherOn && (
    <input
      type="text"
      value={otherText}
      onChange={(e) => onOtherText(e.target.value)}
      placeholder="Tell us more"
      aria-label={`${label} — other`}
      className={`border-2 border-black bg-transparent placeholder-black/50 font-bold text-black outline-none text-[15px] ${
        dropdown
          ? "w-full rounded-2xl px-4 py-3"
          : "mx-3 mb-2 mt-1 rounded-xl px-3 py-2.5"
      }`}
    />
  );

  return (
    <fieldset className="min-w-0 flex flex-col gap-2" aria-labelledby={labelId}>
      <FieldLabel id={labelId}>{label}</FieldLabel>
      {hint && <p className="text-[13px] text-black/60 -mt-1">{hint}</p>}
      {dropdown ? (
        <>
          <div
            ref={boxRef}
            className="relative"
            onBlur={(e) => {
              // tabbing out closes it
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
                setOpen(false);
            }}
          >
            <button
              ref={triggerRef}
              type="button"
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              aria-labelledby={`${labelId} ${valueId}`}
              onClick={() => setOpen((o) => !o)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
              }}
              className={`w-full flex items-center gap-3 rounded-2xl px-4 py-3 md:py-3.5 border-2 ${borderFor(
                touched,
                valid
              )} text-left font-bold text-[15px] md:text-[16px] text-black transition-colors`}
            >
              <span
                id={valueId}
                className={`flex-1 min-w-0 truncate ${selected.length ? "" : "text-black/50"}`}
              >
                {selected.length
                  ? selected.join(", ")
                  : multiple
                    ? "Select all that apply"
                    : "Select one"}
              </span>
              {selected.length > 1 && (
                <span
                  aria-hidden="true"
                  className="flex-none rounded-full bg-black text-evolve-yellow text-[12px] px-2 py-0.5"
                >
                  {selected.length}
                </span>
              )}
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className={`flex-none transition-transform ${open ? "rotate-180" : ""}`}
              >
                <path
                  d="M6 9l6 6 6-6"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            {open && (
              <div
                id={panelId}
                onKeyDown={onPanelKeyDown}
                className="absolute z-20 left-0 right-0 top-full mt-1 max-h-72 overflow-y-auto rounded-2xl border-2 border-black bg-evolve-yellow p-2 flex flex-col gap-1"
                style={{ boxShadow: "4px 4px 0 0 #BF9C05" }}
              >
                {rows}
              </div>
            )}
          </div>
          {otherInput}
        </>
      ) : (
        <div
          className={`rounded-2xl border-2 ${borderFor(
            touched,
            valid
          )} p-2 flex flex-col gap-1 transition-colors`}
        >
          {rows}
          {otherInput}
        </div>
      )}
      {touched && !valid && (
        <p className="text-[13px] font-semibold text-red-700">
          {otherOn && !otherText.trim()
            ? "please tell us what “other” means."
            : multiple
              ? "pick at least one."
              : "pick one."}
        </p>
      )}
    </fieldset>
  );
}

/* ─── success content ─────────────────────────────────────────────────────── */
function CreatorSuccessContent({ email }) {
  return (
    <div className="flex flex-col items-center text-center gap-4 py-10">
      <div className="w-16 h-16 rounded-full border-4 border-green-500 flex items-center justify-center">
        <svg width="30" height="30" viewBox="0 0 36 36" fill="none">
          <path
            d="M8 18l7 7 13-14"
            stroke="#16a34a"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <h1
        className="font-extrabold text-black"
        style={{ fontSize: "clamp(26px,6vw,34px)" }}
      >
        Your application is in!
      </h1>
      <p className="text-black/70 text-sm md:text-base max-w-md">
        we've sent a confirmation to <strong className="text-black">{email}</strong>.
        we're inviting creators in batches — we'll reach out on that email :)
      </p>
      <Link
        data-cta="web_creator_application_back_to_earn"
        to="/earn-with-evolve"
        className="mt-3 font-extrabold px-6 py-3.5 rounded-2xl border-2 border-black bg-black text-evolve-yellow hover:opacity-90 transition-opacity"
        style={{ boxShadow: "4px 4px 0 0 #806804" }}
      >
        Back to earn with evolve
      </Link>
    </div>
  );
}

/* ─── intro copy ──────────────────────────────────────────────────────────── */
function Intro({ mobile = false }) {
  return (
    <>
      <h1
        className={`font-extrabold text-black ${
          mobile ? "text-[26px] leading-[1.1]" : "text-[28px] lg:text-[34px] leading-tight"
        }`}
        style={{ letterSpacing: "-0.02em" }}
      >
        Become an evolve UGC Creator
      </h1>
      <div
        className={`text-black mt-3 leading-snug flex flex-col gap-2 ${
          mobile ? "text-[14px]" : "text-[15px] md:text-[16px]"
        }`}
      >
        <p className="font-bold">Use evolve. Share your experience. Get rewarded.</p>
        <p>
          We're looking for design students, emerging designers and professionals
          who enjoy sharing their experiences, knowledge and perspectives.
        </p>
        <p>
          If you've used evolve and would like to create content around your
          experience, we'd love to hear from you!
        </p>
      </div>
    </>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   page
══════════════════════════════════════════════════════════════════════════ */
export default function CreatorApplication() {
  const { user } = useAuth();

  const [form, setForm] = useState({
    email: "",
    name: "",
    age: "",
    location: "",
    describesYou: "",
    describesOther: "",
    platforms: [],
    platformsOther: "",
    profileLinks: "",
    followers: "",
    frequency: "",
    primaryFollowers: [],
    recentPosts: "",
    usedOnEvolve: [],
    contentTypes: [],
    themes: [],
    website: "" // honeypot
  });
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [done, setDone] = useState(false);

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));
  const setFromEvent = (key) => (e) => set(key)(e.target.value);
  const markTouched = (key) => () => setTouched((t) => ({ ...t, [key]: true }));

  // prefill from an already-signed-in user — still editable
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      name: f.name || user.name || "",
      email: f.email || user.email || ""
    }));
  }, [user]);

  const ageNum = Number(form.age);
  const validity = {
    email: EMAIL_RE.test(form.email.trim()),
    name: form.name.trim().length > 1,
    age: /^\d{1,3}$/.test(form.age.trim()) && ageNum >= 13 && ageNum <= 100,
    location: form.location.trim().length > 1,
    describesYou:
      !!form.describesYou &&
      (form.describesYou !== OTHER || !!form.describesOther.trim()),
    platforms:
      form.platforms.length > 0 &&
      (!form.platforms.includes(OTHER) || !!form.platformsOther.trim()),
    profileLinks: form.profileLinks.trim().length > 3,
    followers: !!form.followers,
    frequency: !!form.frequency,
    primaryFollowers: form.primaryFollowers.length > 0,
    recentPosts: true, // optional
    usedOnEvolve: form.usedOnEvolve.length > 0,
    contentTypes: form.contentTypes.length > 0,
    themes: form.themes.length > 0
  };
  const isFormValid = Object.values(validity).every(Boolean);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");
    setTouched(Object.fromEntries(Object.keys(validity).map((k) => [k, true])));

    if (!isFormValid) {
      setSubmitError("please fill in all the required fields correctly.");
      return;
    }

    const withOther = (values, otherText) =>
      values.map((v) => (v === OTHER ? `Other: ${otherText.trim()}` : v));

    const payload = {
      email: form.email.trim(),
      name: form.name.trim(),
      age: ageNum,
      location: form.location.trim(),
      describes_you:
        form.describesYou === OTHER
          ? `Other: ${form.describesOther.trim()}`
          : form.describesYou,
      platforms: withOther(form.platforms, form.platformsOther),
      profile_links: form.profileLinks.trim(),
      followers: form.followers,
      posting_frequency: form.frequency,
      primary_followers: form.primaryFollowers,
      recent_post_links: form.recentPosts.trim(),
      used_on_evolve: form.usedOnEvolve,
      content_types: form.contentTypes,
      content_themes: form.themes,
      website: form.website
    };

    setSubmitting(true);
    try {
      // send the signed-in user's token so the function can link the row to
      // their account; signed-out visitors go through with the anon key.
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token || SUPABASE_ANON_KEY;

      const res = await fetch(`${SUPABASE_URL}/functions/v1/creator-application`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_ANON_KEY
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      console.error("creator application submit error", err);
      setSubmitError("something went wrong, please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const fields = (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      {/* honeypot — hidden from people, bots fill it */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={form.website}
        onChange={setFromEvent("website")}
        className="hidden"
        aria-hidden="true"
      />

      <TextField
        label="Email"
        type="email"
        value={form.email}
        onChange={setFromEvent("email")}
        onBlur={markTouched("email")}
        touched={touched.email}
        valid={validity.email}
        placeholder="Your email address"
      />
      <TextField
        label="Your name"
        value={form.name}
        onChange={setFromEvent("name")}
        onBlur={markTouched("name")}
        touched={touched.name}
        valid={validity.name}
        placeholder="Your name here"
      />
      <TextField
        label="Your age"
        inputMode="numeric"
        value={form.age}
        onChange={(e) => set("age")(e.target.value.replace(/\D/g, "").slice(0, 3))}
        onBlur={markTouched("age")}
        touched={touched.age}
        valid={validity.age}
        placeholder="e.g. 21"
      />
      <TextField
        label="Where are you based?"
        value={form.location}
        onChange={setFromEvent("location")}
        onBlur={markTouched("location")}
        touched={touched.location}
        valid={validity.location}
        placeholder="City, country"
      />
      <ChoiceGroup
        name="describesYou"
        dropdown
        label="What describes you the best?"
        options={DESCRIBES_OPTIONS}
        value={form.describesYou}
        onChange={(v) => {
          set("describesYou")(v);
          markTouched("describesYou")();
        }}
        otherText={form.describesOther}
        onOtherText={set("describesOther")}
        touched={touched.describesYou}
        valid={validity.describesYou}
      />
      <ChoiceGroup
        name="platforms"
        label="Which platforms are you active on?"
        options={PLATFORM_OPTIONS}
        multiple
        value={form.platforms}
        onChange={(v) => {
          set("platforms")(v);
          markTouched("platforms")();
        }}
        otherText={form.platformsOther}
        onOtherText={set("platformsOther")}
        touched={touched.platforms}
        valid={validity.platforms}
      />
      <TextField
        label="Share your public profile links"
        multiline
        value={form.profileLinks}
        onChange={setFromEvent("profileLinks")}
        onBlur={markTouched("profileLinks")}
        touched={touched.profileLinks}
        valid={validity.profileLinks}
        placeholder="One link per line"
      />
      <ChoiceGroup
        name="followers"
        dropdown
        label="Approximately how many followers do you have on each platform?"
        options={FOLLOWER_OPTIONS}
        value={form.followers}
        onChange={(v) => {
          set("followers")(v);
          markTouched("followers")();
        }}
        touched={touched.followers}
        valid={validity.followers}
      />
      <ChoiceGroup
        name="frequency"
        dropdown
        label="How frequently do you create and publish content?"
        options={FREQUENCY_OPTIONS}
        value={form.frequency}
        onChange={(v) => {
          set("frequency")(v);
          markTouched("frequency")();
        }}
        touched={touched.frequency}
        valid={validity.frequency}
      />
      <ChoiceGroup
        name="primaryFollowers"
        dropdown
        label="Who are your primary followers?"
        options={PRIMARY_FOLLOWER_OPTIONS}
        multiple
        value={form.primaryFollowers}
        onChange={(v) => {
          set("primaryFollowers")(v);
          markTouched("primaryFollowers")();
        }}
        touched={touched.primaryFollowers}
        valid={validity.primaryFollowers}
      />
      <TextField
        label="Share links to 2–3 of your recent posts that best represent your content."
        required={false}
        multiline
        value={form.recentPosts}
        onChange={setFromEvent("recentPosts")}
        onBlur={markTouched("recentPosts")}
        touched={touched.recentPosts}
        valid={validity.recentPosts}
        placeholder="One link per line (optional)"
      />
      <ChoiceGroup
        name="usedOnEvolve"
        dropdown
        label="What have you used or participated in on evolve?"
        options={USED_ON_EVOLVE_OPTIONS}
        multiple
        value={form.usedOnEvolve}
        onChange={(v) => {
          set("usedOnEvolve")(v);
          markTouched("usedOnEvolve")();
        }}
        touched={touched.usedOnEvolve}
        valid={validity.usedOnEvolve}
      />
      <ChoiceGroup
        name="contentTypes"
        dropdown
        label="What kind of content do you enjoy creating?"
        options={CONTENT_TYPE_OPTIONS}
        multiple
        value={form.contentTypes}
        onChange={(v) => {
          set("contentTypes")(v);
          markTouched("contentTypes")();
        }}
        touched={touched.contentTypes}
        valid={validity.contentTypes}
      />
      <ChoiceGroup
        name="themes"
        dropdown
        label="Which evolve content themes interest you the most?"
        options={THEME_OPTIONS}
        multiple
        value={form.themes}
        onChange={(v) => {
          set("themes")(v);
          markTouched("themes")();
        }}
        touched={touched.themes}
        valid={validity.themes}
      />

      {submitError && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {submitError}
        </p>
      )}

      <button
        data-cta="web_creator_application_submit"
        type="submit"
        disabled={submitting}
        className="mt-1 inline-flex items-center justify-center gap-2 font-extrabold px-6 py-3.5 rounded-2xl border-2 border-black bg-black text-evolve-yellow transition-opacity duration-150 hover:opacity-80 disabled:opacity-60"
        style={{ boxShadow: "4px 4px 0 0 #BF9C05" }}
      >
        {submitting ? "Submitting…" : "Submit"}
        {!submitting && <RightArrowIcon />}
      </button>
    </form>
  );

  return (
    <div className="font-bricolage bg-evolve-yellow">
      <SEO
        title="Apply — evolve creator program"
        description="Apply to the evolve creator program. Use evolve, share your real experience, and get rewarded."
        path="/earn-with-evolve/apply"
      />

      {/* ── Desktop — pinned below the nav; only the right column scrolls ── */}
      <div
        className="hidden md:flex"
        style={{ position: "fixed", top: NAV_HEIGHT, left: 0, right: 0, bottom: 0 }}
      >
        <div className="w-[42%] h-full flex-shrink-0 bg-[#161616]">
          <img
            src={signin_left_pannel}
            alt="evolve — grow your design career in public."
            className="w-full h-full object-cover"
          />
        </div>
        <div className="flex-1 h-full overflow-y-auto bg-evolve-yellow yellow-scrollbar">
          <div className="pl-16 lg:pl-24 pr-10 lg:pr-16 py-12 max-w-3xl">
            {done ? (
              <CreatorSuccessContent email={form.email.trim()} />
            ) : (
              <>
                <Intro />
                <div className="mt-8">{fields}</div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Mobile ── */}
      <div className="flex md:hidden flex-col" style={{ paddingTop: NAV_HEIGHT }}>
        <div className="px-5 py-8">
          {done ? (
            <CreatorSuccessContent email={form.email.trim()} />
          ) : (
            <>
              <Intro mobile />
              <div className="mt-7">{fields}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
