import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { Avatar, Icon, PageHead, Sheet, SheetClose, roleLines, withScheme, shortUrl, initials } from "./ui";
import { AddFileSheet, fileLabel } from "./TalentPool";
import { PhotoSheet } from "./SettingsView";

/* Network: only for people in the talent pool (Dec 2026 refinements,
   evolve_designers_desktop.html / _mobile.html).

     My card       photo · name · role · a one-line headline drafted from
                   their resume + portfolio (profile-headline edge fn) ·
                   skills · Portfolio / Resume. The pencil edits it.
     Publish       opens a consent sheet → profile_published; the card then
                   shows its public link (/p/:username), the same card that
                   corporates and anyone they share it with will see.
     Explore       other designers in the pool (talent_pool_members()) and a
                   Jobs placeholder. Phones open it from the compass in the
                   header; desktop shows it under the card. */

const CHIPS = ["All", "Student", "Working", "UX", "Product", "Brand", "Motion", "Research", "Graphic"];
const COLORS = ["#FFD007", "#DF0586", "#A35BFB", "#C2FD5C"];
const CARD_FIELDS = "username, headline, skills, profile_published";
const HEADLINE_MAX = 110;

const compass = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M15.8 8.2l-2.1 5.5-5.5 2.1 2.1-5.5z" />
  </svg>
);

function personLine(p) {
  if (p.career_stage === "working") return [p.designation, p.company].filter(Boolean).join(" at ") || "Working professional";
  if (p.career_stage === "student") return ["Student", p.stream || p.school_name].filter(Boolean).join(" · ");
  return p.designation || "Designer";
}

// Google / LinkedIn sign-in photos come as small thumbnails (e.g. "=s96-c"),
// which go blurry on a big card: ask for a large one instead
export function bigPhoto(url) {
  if (!url) return url;
  if (/googleusercontent\.com/.test(url)) return url.replace(/=s\d+(-c)?$/, "=s1000-c").replace(/\/s\d+(-c)?\//, "/s1000-c/");
  return url;
}

export const publicUrl = (username) => `${window.location.origin}/p/${username}`;

/* ── the card itself: shared by Network and the public page (/p/:username) ── */
export function ProfileCard({ person, role, headline, skills, links, onEdit, writing, footer }) {
  const skillLine = (skills?.length ? skills : [person.design_area].filter(Boolean)).slice(0, 3).join(" · ");
  return (
    <div className="evx-pc">
      <div className={`evx-pc-ph${person.avatar_url ? " has" : " none"}`}>
        {person.avatar_url ? <img src={bigPhoto(person.avatar_url)} alt="" /> : <span className="ini">{initials(person.name)}</span>}
      </div>
      <div className="evx-pc-body">
        <div className="evx-pc-det">
          <div className="row">
            <div className="ttl">
              <h3>{person.name || "evolve designer"}</h3>
              {role && <span className="role">{role}</span>}
            </div>
            {onEdit && (
              <button type="button" className="evx-pc-edit" aria-label="Edit profile" title="Edit profile" data-cta="app_network_edit" onClick={onEdit}>
                <Icon.pen />
              </button>
            )}
          </div>
          {writing ? (
            <p className="about writing" aria-live="polite">
              <Icon.sparkle /> Writing your one-liner from your work…
            </p>
          ) : (
            headline && <p className="about">{headline}</p>
          )}
          {skillLine && <small className="skills">{skillLine}</small>}
          {(links.portfolio || links.resume) && (
            <div className="links">
              {["portfolio", "resume"].map((k) =>
                links[k] ? (
                  <a key={k} href={withScheme(links[k])} target="_blank" rel="noopener noreferrer" title={fileLabel(links[k])}>
                    {k === "portfolio" ? "Portfolio" : "Resume"}
                  </a>
                ) : null
              )}
            </div>
          )}
        </div>
        {footer && <div className="evx-pc-foot">{footer}</div>}
      </div>
    </div>
  );
}

export default function NetworkView({ user, setUser, pool, onBack, desktop = false }) {
  const [view, setView] = useState("me"); // phones: "me" | "explore"
  const [card, setCard] = useState(null); // { username, headline, skills, profile_published }
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [consent, setConsent] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);

  const say = (t) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  };

  async function saveCard(patch) {
    const { data, error } = await supabase.from("profiles").update(patch).eq("id", user.id).select(`${CARD_FIELDS}, name, avatar_url`).maybeSingle();
    if (error || !data) throw new Error(error?.message || "That didn't save. Try again.");
    const { name, avatar_url, ...rest } = data;
    setCard(rest);
    setUser?.((u) => (u ? { ...u, name, avatar_url } : u));
    return data;
  }

  // the one-liner: drafted from their resume + portfolio
  async function draftHeadline() {
    const { data, error } = await supabase.functions.invoke("profile-headline", { body: {} });
    if (error || !data?.headline) {
      let msg = "Couldn't write one right now. Try again in a bit.";
      try {
        const body = await error?.context?.json?.();
        if (body?.error) msg = body.error;
      } catch {
        /* keep the generic message */
      }
      throw new Error(msg);
    }
    return data;
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("profiles").select(CARD_FIELDS).eq("id", user.id).maybeSingle();
      if (!alive) return;
      const c = data || { username: user.username, headline: null, skills: [], profile_published: false };
      setCard(c);
      // first visit: write their one-liner for them
      if (!c.headline && (pool.sources.portfolio || pool.sources.resume)) {
        setWriting(true);
        try {
          const d = await draftHeadline();
          if (!alive) return;
          await saveCard({ headline: d.headline, ...(c.skills?.length ? {} : { skills: d.skills }) });
        } catch (e) {
          console.warn("profile-headline:", e.message);
        } finally {
          if (alive) setWriting(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const role = roleLines(user).join(" · ") || "Designer";
  const published = !!card?.profile_published && !!card?.username;
  const url = card?.username ? publicUrl(card.username) : "";

  async function share() {
    try {
      if (navigator.share && !desktop) {
        await navigator.share({ title: `${user.name || "My"} · evolve`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch {
      /* closed the share sheet */
    }
  }

  const footer = !card ? null : published ? (
    <div className="evx-pub-live">
      <span className="dot" aria-hidden="true" />
      <a href={url} target="_blank" rel="noopener noreferrer" data-cta="app_network_public_link">
        {url.replace(/^https?:\/\//, "")}
      </a>
      <button type="button" className="evx-pub-share" onClick={share} data-cta="app_network_share">
        {desktop ? "Copy link" : "Share"}
      </button>
    </div>
  ) : (
    <button type="button" className="evx-btn wide" data-cta="app_network_publish" onClick={() => setConsent(true)}>
      Publish profile
    </button>
  );

  const myCard = (
    <ProfileCard
      person={user}
      role={role}
      headline={card?.headline}
      skills={card?.skills}
      links={pool.sources}
      writing={writing}
      onEdit={card ? () => setEditing(true) : undefined}
      footer={footer}
    />
  );

  const sheets = (
    <>
      {editing && (
        <EditCardSheet
          user={user}
          card={card}
          pool={pool}
          published={published}
          onSave={saveCard}
          draftHeadline={draftHeadline}
          setUser={setUser}
          onClose={() => setEditing(false)}
          onDone={(msg) => (setEditing(false), say(msg))}
        />
      )}
      {consent && (
        <ConsentSheet
          onClose={() => setConsent(false)}
          onAgree={async () => {
            await saveCard({ profile_published: true, profile_published_at: new Date().toISOString() });
            setConsent(false);
            say("Your profile is live");
          }}
        />
      )}
      {toast && (
        <div className="evx-toast" role="status">
          {toast}
        </div>
      )}
    </>
  );

  // phones: Explore is its own screen behind the compass
  if (!desktop && view === "explore") {
    return (
      <div className="evx-net">
        <PageHead title="Explore" onBack={() => setView("me")} />
        <Explore />
      </div>
    );
  }

  return (
    <div className="evx-net">
      <PageHead
        title="Network"
        onBack={desktop ? undefined : onBack}
        sub={desktop ? "Your public profile in the talent pool." : undefined}
        right={
          desktop ? undefined : (
            <button type="button" className="evx-explore-btn" aria-label="Explore designers and jobs" title="Explore" data-cta="app_network_explore" onClick={() => setView("explore")}>
              {compass()}
            </button>
          )
        }
      />
      {myCard}
      {desktop && (
        <div className="evx-net-list">
          <Explore />
        </div>
      )}
      {sheets}
    </div>
  );
}

/* ── Explore / Jobs for me ─────────────────────────────────────────────── */
function Explore() {
  const [seg, setSeg] = useState("explore");
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState("");
  const [chipsOpen, setChipsOpen] = useState(false);
  const [chip, setChip] = useState("All");

  useEffect(() => {
    let alive = true;
    supabase.rpc("talent_pool_members").then(({ data, error }) => {
      if (error) console.warn("talent_pool_members:", error.message);
      if (alive) setPeople(data || []);
    });
    return () => {
      alive = false;
    };
  }, []);

  const query = q.trim().toLowerCase();
  const list = useMemo(
    () =>
      (people || []).filter((p) => {
        const hay = [p.name, p.designation, p.company, p.stream, p.school_name, p.design_area, p.headline, ...(p.skills || [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const chipOk =
          chip === "All" ||
          (chip === "Student" && p.career_stage === "student") ||
          (chip === "Working" && p.career_stage === "working") ||
          hay.includes(chip.toLowerCase());
        return chipOk && (!query || hay.includes(query));
      }),
    [people, chip, query]
  );

  return (
    <>
      <div className="evx-seg" role="tablist" aria-label="Network sections">
        {[["explore", "Explore"], ["jobs", "Jobs for me"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={seg === k} className={seg === k ? "on" : ""} onClick={() => setSeg(k)}>
            {l}
          </button>
        ))}
      </div>

      {seg === "explore" ? (
        <>
          <div className="evx-net-tools">
            <label className="evx-net-search">
              <Icon.search />
              <input type="search" placeholder="Search designers" aria-label="Search designers" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            </label>
            <button
              type="button"
              className={`evx-net-filter${chipsOpen ? " on" : ""}`}
              aria-expanded={chipsOpen}
              aria-label="Filter designers"
              onClick={() => setChipsOpen((v) => !v)}
            >
              <Icon.filter />
            </button>
          </div>
          {chipsOpen && (
            <div className="evx-chips">
              {CHIPS.map((c) => (
                <button key={c} type="button" aria-pressed={chip === c} className={chip === c ? "on" : ""} onClick={() => setChip(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <div className="evx-people">
            {people === null ? (
              <div className="evx-spin" />
            ) : list.length === 0 ? (
              <p className="evx-none">{people.length ? "No designers match that yet." : "You’re one of the first in the pool. More designers are on the way."}</p>
            ) : (
              list.map((p, i) => {
                // their public page if they published it, else their portfolio
                const href = p.published && p.username ? `/p/${p.username}` : p.portfolio ? withScheme(p.portfolio) : null;
                const Row = href ? "a" : "div";
                return (
                  <Row
                    key={p.id}
                    className="evx-person"
                    style={{ "--i": Math.min(i, 10) }}
                    {...(href ? { href, target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    <Avatar user={p} style={p.avatar_url ? undefined : { background: COLORS[i % 4] }} />
                    <span style={{ minWidth: 0 }}>
                      <b>{p.name || "evolve designer"}</b>
                      <small>{personLine(p)}</small>
                      {p.headline ? <small className="hl">{p.headline}</small> : p.design_area && <small>{p.design_area}</small>}
                      {!p.published && p.portfolio && <small style={{ color: "#FFD007" }}>{fileLabel(p.portfolio) || shortUrl(p.portfolio)}</small>}
                    </span>
                  </Row>
                );
              })
            )}
          </div>
        </>
      ) : (
        <div className="evx-net-empty">
          <span className="ico">
            <Icon.briefcase />
          </span>
          <h3>Jobs for you are on the way</h3>
          <p>We’re talking to hiring teams and will add roles that fit your profile here.</p>
        </div>
      )}
    </>
  );
}

/* ── publish: say what goes public, then agree ────────────────────────── */
function ConsentSheet({ onClose, onAgree }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Sheet onClose={busy ? undefined : onClose} label="Publish your profile">
      <SheetClose onClick={onClose} />
      <h2>Publish your profile</h2>
      <p>You get a public link anyone can open. Hiring teams on evolve see it too. This is what shows on that page.</p>
      <ul className="evx-cons-list">
        <li>Your name, photo and role</li>
        <li>Your one-liner and skills</li>
        <li>Your portfolio link</li>
        <li>Your resume</li>
      </ul>
      <button
        type="button"
        className="evx-btn wide"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await onAgree();
          } catch (e) {
            setError(e.message);
            setBusy(false);
          }
        }}
      >
        {busy ? "Publishing…" : "Agree and publish"}
      </button>
      {error && <p className="evx-err" role="alert">{error}</p>}
      <p className="evx-cons-note">
        By continuing, you agree to evolve showing these details on your public page, and to our{" "}
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          Terms
        </a>{" "}
        and{" "}
        <a href="/privacy" target="_blank" rel="noopener noreferrer">
          Privacy policy
        </a>
        . You can unpublish anytime.
      </p>
    </Sheet>
  );
}

/* ── the pencil: edit what the card shows ─────────────────────────────── */
function EditCardSheet({ user, card, pool, published, onSave, draftHeadline, setUser, onClose, onDone }) {
  const [name, setName] = useState(user.name || "");
  const [headline, setHeadline] = useState(card?.headline || "");
  const [skills, setSkills] = useState((card?.skills || []).join(", "));
  const [busy, setBusy] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState("");
  const [sub, setSub] = useState(null); // "photo" | "portfolio" | "resume"

  const skillList = skills
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  const changed =
    name.trim() !== (user.name || "") || headline.trim() !== (card?.headline || "") || skillList.join("|") !== (card?.skills || []).join("|");

  async function save() {
    setBusy(true);
    setError("");
    try {
      await onSave({ name: name.trim() || user.name, headline: headline.trim() || null, skills: skillList });
      onDone("Profile updated");
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function redraft() {
    setDrafting(true);
    setError("");
    try {
      const d = await draftHeadline();
      setHeadline(d.headline);
      if (!skillList.length && d.skills?.length) setSkills(d.skills.join(", "));
    } catch (e) {
      setError(e.message);
    } finally {
      setDrafting(false);
    }
  }

  if (sub === "photo") {
    const savePhoto = async (patch) => {
      const { data, error } = await supabase.from("profiles").update(patch).eq("id", user.id).select("avatar_url").maybeSingle();
      if (error || !data) throw new Error(error?.message || "That didn't save. Try again.");
      setUser?.((u) => (u ? { ...u, ...data } : u));
    };
    return <PhotoSheet user={user} save={savePhoto} onClose={() => setSub(null)} />;
  }
  if (sub === "portfolio" || sub === "resume") {
    return <AddFileSheet kind={sub} current={pool.sources[sub]} onSave={pool.saveSource} onClose={() => setSub(null)} />;
  }

  return (
    <Sheet onClose={busy ? undefined : onClose} label="Edit profile" className="evx-pe">
      <SheetClose onClick={onClose} />
      <h2>Edit profile</h2>
      <div className="evx-pe-scroll">
        <button type="button" className="evx-pe-photo" onClick={() => setSub("photo")}>
          <Avatar user={user} />
          <span>Change photo</span>
        </button>

        <label className="evx-label" htmlFor="evx-pe-name">
          Name
        </label>
        <input id="evx-pe-name" className="evx-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />

        <label className="evx-label" htmlFor="evx-pe-about">
          About you
        </label>
        <textarea
          id="evx-pe-about"
          className="evx-input evx-pe-about"
          rows={3}
          maxLength={HEADLINE_MAX}
          placeholder="One line about you"
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
        />
        <div className="evx-pe-ai">
          <span>
            {headline.length}/{HEADLINE_MAX} · written from your resume and portfolio
          </span>
          <button type="button" onClick={redraft} disabled={drafting || busy}>
            {drafting ? "Writing…" : "Write again"}
          </button>
        </div>

        <label className="evx-label" htmlFor="evx-pe-skills">
          Skills
        </label>
        <input
          id="evx-pe-skills"
          className="evx-input"
          placeholder="UX/UI design, Brand design, Motion design"
          value={skills}
          onChange={(e) => setSkills(e.target.value)}
        />

        <span className="evx-label">Portfolio and resume</span>
        <div className="evx-pe-files">
          {["portfolio", "resume"].map((k) => (
            <button key={k} type="button" className="evx-pe-file" onClick={() => setSub(k)}>
              {k === "portfolio" ? <Icon.portfolio /> : <Icon.resume />}
              <span>
                <b>{k === "portfolio" ? "Portfolio" : "Resume"}</b>
                <small>{pool.sources[k] ? fileLabel(pool.sources[k]) : "Add"}</small>
              </span>
              <Icon.chev className="go" />
            </button>
          ))}
        </div>
        <p className="evx-note" style={{ marginTop: 10 }}>
          Your role comes from Settings → Current status.
        </p>
      </div>

      <button type="button" className="evx-btn wide" disabled={!changed || busy} onClick={save}>
        {busy ? "Saving…" : "Save changes"}
      </button>
      {error && <p className="evx-err" role="alert">{error}</p>}
      {published && (
        <button
          type="button"
          className="evx-pe-unpub"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSave({ profile_published: false });
              onDone("Profile unpublished");
            } catch (e) {
              setError(e.message);
              setBusy(false);
            }
          }}
        >
          Unpublish profile
        </button>
      )}
    </Sheet>
  );
}
