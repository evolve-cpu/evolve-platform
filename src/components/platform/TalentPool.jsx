import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { callAdminApi } from "../../supabaseAdminClient";
import { Icon, Sheet, SheetClose, fmtSlot, isLink, withScheme, shortUrl } from "./ui";
import { useDevFlags } from "./devFlags";

/*
  Talent pool (platform_redesign_talent_pool.sql):

    none ──Apply──▶ review ──admin──▶ approved   → Network tab appears
                          └──admin──▶ rejected   → reason + book a call;
                                                   re-adding a file re-applies

  Portfolio and resume live on the same profile columns the AI profile uses
  (portfolio_link / portfolio_file_url, resume_link / resume_file_url).
  Calls are booked from the shared verification_slots that admins already
  create in the verification tab.
*/

const ACCEPT = { portfolio: ".pdf,.ppt,.pptx,.odp,.zip", resume: ".pdf,.doc,.docx" };
const MAX_MB = 10;
const POOL_FIELDS =
  "talent_pool_status, talent_pool_reason, talent_pool_applied_at, talent_pool_slot_id, portfolio_link, portfolio_file_url, resume_link, resume_file_url";

export function useTalentPool(user, setUser) {
  const dev = useDevFlags(); // localhost test panel can fake a decision
  const [slot, setSlot] = useState(null); // { id, starts_at } of the booked call

  const patchUser = useCallback(
    (row) => setUser((u) => (u ? { ...u, ...row } : u)),
    [setUser]
  );

  // pick up an admin's decision without a reload: on mount and whenever the
  // tab comes back into focus
  const refresh = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase.from("profiles").select(POOL_FIELDS).eq("id", user.id).maybeSingle();
    if (data) {
      setUser((u) => {
        if (!u) return u;
        const changed = Object.keys(data).some((k) => (u[k] ?? null) !== (data[k] ?? null));
        return changed ? { ...u, ...data } : u;
      });
    }
  }, [user?.id, setUser]);

  useEffect(() => {
    refresh();
    const onFocus = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [refresh]);

  const slotId = user?.talent_pool_slot_id || null;
  useEffect(() => {
    if (!slotId) {
      setSlot(null);
      return;
    }
    let alive = true;
    supabase
      .from("verification_slots")
      .select("id, starts_at")
      .eq("id", slotId)
      .maybeSingle()
      .then(({ data }) => alive && setSlot(data || null));
    return () => {
      alive = false;
    };
  }, [slotId]);

  const sources = {
    portfolio: user?.portfolio_link || user?.portfolio_file_url || null,
    resume: user?.resume_link || user?.resume_file_url || null
  };

  async function saveSource(kind, { link, file }) {
    const payload = {};
    if (file) {
      if (file.size > MAX_MB * 1024 * 1024) throw new Error(`That file is over ${MAX_MB} MB.`);
      const ext = file.name.split(".").pop();
      const path = `${user.id}/${kind}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("portfolio-files").upload(path, file, { upsert: true });
      if (upErr) throw new Error(upErr.message);
      const { data } = supabase.storage.from("portfolio-files").getPublicUrl(path);
      payload[`${kind}_file_url`] = data?.publicUrl || null;
      payload[`${kind}_link`] = null;
    } else {
      payload[`${kind}_link`] = withScheme(link.trim());
      payload[`${kind}_file_url`] = null;
    }
    // a rejected application goes back into review with the new work
    if (user.talent_pool_status === "rejected") payload.talent_pool_status = "review";
    const { data, error } = await supabase.from("profiles").update(payload).eq("id", user.id).select(POOL_FIELDS).maybeSingle();
    if (error || !data) throw new Error(error?.message || "Your change didn't save. Try again.");
    patchUser(data);
  }

  // Joining is instant for now: no admin review in between. The
  // protect_talent_pool_fields() trigger (talent_pool_self_join.sql) lets a
  // user move themselves to "approved" once both files are on their profile.
  async function apply() {
    const { data, error } = await supabase
      .from("profiles")
      .update({ talent_pool_status: "approved" })
      .eq("id", user.id)
      .select(POOL_FIELDS)
      .maybeSingle();
    if (!error && data && data.talent_pool_status !== "approved") {
      // the DB trigger put the old status back: talent_pool_self_join_public_profile.sql isn't applied yet
      console.warn("talent pool: self-join blocked by protect_talent_pool_fields(). Run talent_pool_self_join_public_profile.sql.");
    }
    if (error || data?.talent_pool_status !== "approved") throw new Error(error?.message || "Couldn't add you to the pool. Try again.");
    patchUser(data);
    // tells the team on Discord; not awaited, joining doesn't depend on it
    callAdminApi({ op: "talent_pool_joined" }).then((r) => r.error && console.warn("talent pool notify:", r.error.message));
  }

  async function book(newSlot) {
    // claim first; the RLS policy only matches a slot that's still open
    const { data: claimed, error } = await supabase
      .from("verification_slots")
      .update({ is_booked: true, booked_by: user.id })
      .eq("id", newSlot.id)
      .eq("is_booked", false)
      .select("id, starts_at");
    if (error || !claimed?.length) throw new Error("Someone just took that time. Pick another one.");
    if (slotId && slotId !== newSlot.id) {
      await supabase.from("verification_slots").update({ is_booked: false, booked_by: null }).eq("id", slotId);
    }
    const { data } = await supabase
      .from("profiles")
      .update({ talent_pool_slot_id: newSlot.id })
      .eq("id", user.id)
      .select(POOL_FIELDS)
      .maybeSingle();
    if (data) patchUser(data);
    setSlot(claimed[0]);
  }

  return {
    status: dev.pool ? (dev.pool === "none" ? null : dev.pool) : user?.talent_pool_status || null,
    reason: dev.pool === "rejected" ? "Test mode: the portfolio needs two in-depth case studies with your process, not just final screens." : user?.talent_pool_reason || "",
    sources,
    slot,
    saveSource,
    apply,
    book,
    refresh
  };
}

/* ── the Level up cards (also shown inside a rejected status card) ───── */
export const PROGRAMME_ART = {
  review: "https://res.cloudinary.com/diuswhkzn/image/upload/v1786435747/Portfolio_review_ci4ula.png",
  mentor: "https://res.cloudinary.com/diuswhkzn/image/upload/v1786435747/Mentorship_pawdce.png"
};

export function LevelUpGrid({ onOpen, outlined = false, reviewLabel, mentorLabel }) {
  return (
    <div className={`evx-lv${outlined ? " outlined" : ""}`}>
      <button type="button" className="review" data-cta="app_profile_levelup_review" onClick={() => onOpen("portfolio-review")}>
        <img src={PROGRAMME_ART.review} alt="" loading="lazy" />
        <b>Portfolio review</b>
        <small>{reviewLabel || "Honest 1:1 feedback on your work"}</small>
        <Icon.arrow className="go" />
      </button>
      <button type="button" className="mentor" data-cta="app_profile_levelup_mentorship" onClick={() => onOpen("mentorship")}>
        <img src={PROGRAMME_ART.mentor} alt="" loading="lazy" />
        <b>Mentorship</b>
        <small>{mentorLabel || "1:1 guidance for your design career"}</small>
        <Icon.arrow className="go" />
      </button>
    </div>
  );
}

const STATUS_COPY = {
  review: { label: "Under review", icon: Icon.clock },
  approved: { label: "Approved", icon: Icon.check },
  rejected: { label: "Not approved this time", icon: Icon.alert }
};

/* ── My profile → talent pool card, or My work + status once applied ─── */
export function TalentPoolSection({ pool, onOpenProgramme, levelUpLabels }) {
  const [adding, setAdding] = useState(null); // "portfolio" | "resume"
  const [callOpen, setCallOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { status, sources, slot } = pool;
  const ready = !!(sources.portfolio && sources.resume);

  async function apply() {
    setBusy(true);
    setError("");
    try {
      await pool.apply();
      // useCelebration() sees "approved" and plays "You’re in the talent pool"
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const sheets = (
    <>
      {adding && <AddFileSheet kind={adding} current={sources[adding]} onSave={pool.saveSource} onClose={() => setAdding(null)} />}
      {callOpen && (
        <CallSheet
          rejected={status === "rejected"}
          currentId={slot?.id}
          onBook={pool.book}
          onClose={() => setCallOpen(false)}
        />
      )}
    </>
  );

  // ── not in yet: the join card. Older applications still "in review"
  //    get it too, since joining no longer waits on a review ──
  if (!status || status === "review") {
    return (
      <section className="evx-sec evx-pool">
        <span className="evx-pool-eyebrow">Join evolve’s exclusive talent pool</span>
        <h3>Get discovered. Get hired.</h3>
        <p>We’ll need both to find you a good match.</p>
        <div className="evx-up">
          {["portfolio", "resume"].map((k) => (
            <button
              key={k}
              type="button"
              className={`evx-up-row${sources[k] ? " added" : ""}`}
              data-cta={`app_pool_add_${k}`}
              onClick={() => setAdding(k)}
            >
              <span className="evx-up-ico">{k === "portfolio" ? <Icon.portfolio /> : <Icon.resume />}</span>
              <span className="evx-up-text">
                <b>{k === "portfolio" ? "Portfolio" : "Resume"}</b>
                <small>{sources[k] ? fileLabel(sources[k]) : ""}</small>
              </span>
              <span className="evx-tick" aria-hidden="true">
                <Icon.check />
              </span>
            </button>
          ))}
        </div>
        {/* glows once both files are in, to draw the eye to the last step */}
        <button
          type="button"
          className={`evx-btn wide evx-pool-join${ready && !busy ? " glow" : ""}`}
          data-cta="app_pool_apply"
          disabled={!ready || busy}
          onClick={apply}
        >
          {busy ? "Joining…" : "Join the pool"} {!busy && <Icon.arrow />}
        </button>
        {error && <p className="evx-err" role="alert">{error}</p>}
        {sheets}
      </section>
    );
  }

  // approved people get the Network tab instead (where their card lives)
  if (status === "approved") return sheets;

  const S = STATUS_COPY[status];
  return (
    <section className="evx-sec">
      <h4>My work</h4>
      <div className="evx-status" role="status" aria-live="polite">
        <div className="top">
          <span className={`badge ${status}`}>
            <S.icon />
          </span>
          <span>
            <p className="eyebrow">Talent pool application</p>
            <p className="state">{S.label}</p>
          </span>
        </div>
        {status === "review" ? (
          <>
            <h3>We’re reviewing your portfolio and resume</h3>
            <p className="text">We’ll get back to you in 3 to 5 working days.</p>
          </>
        ) : (
          <>
            <h3>We couldn’t add you to the pool yet</h3>
            {pool.reason && (
              <div className="reason">
                <b>Why</b>
                {pool.reason}
              </div>
            )}
            {slot ? (
              <BookedRow slot={slot} note="Call booked" onChange={() => setCallOpen(true)} />
            ) : (
              <>
                <p className="ask">Want to understand this better? Book a call and we’ll walk you through the feedback and what to work on.</p>
                <button type="button" className="evx-btn" data-cta="app_pool_rejected_book_call" onClick={() => setCallOpen(true)}>
                  Book a call <Icon.arrow />
                </button>
              </>
            )}
            <div className="nudge">
              <b>Level up before you reapply</b>
              <LevelUpGrid outlined onOpen={onOpenProgramme} {...levelUpLabels} />
            </div>
          </>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {["portfolio", "resume"].map((k) =>
          sources[k] ? (
            <a key={k} className="evx-work" href={withScheme(sources[k])} target="_blank" rel="noopener noreferrer">
              <span className="evx-up-ico">{k === "portfolio" ? <Icon.portfolio /> : <Icon.resume />}</span>
              <span className="evx-work-name">
                {k === "portfolio" ? "Portfolio" : "Resume"}
                <small>
                  <i className={`evx-dot ${status}`} style={{ width: 6, height: 6, flexBasis: 6 }} />
                  {status === "review" ? "Under review" : "Needs changes"}
                </small>
              </span>
              <Icon.chev className="go" />
            </a>
          ) : null
        )}
      </div>

      {status === "review" &&
        (slot ? (
          <BookedRow slot={slot} note="Call booked ✓ you’ll enter the pool once verified" onChange={() => setCallOpen(true)} />
        ) : (
          <button type="button" className="evx-btn wide" style={{ marginTop: 14 }} data-cta="app_pool_verify_call" onClick={() => setCallOpen(true)}>
            Get verified on a call <Icon.arrow />
          </button>
        ))}
      {status === "rejected" && (
        <p className="evx-note">Updated your work? Replace your portfolio or resume in Settings and we’ll review it again.</p>
      )}
      {sheets}
    </section>
  );
}

function BookedRow({ slot, note, onChange }) {
  return (
    <div className="evx-booked">
      <span>
        <b>{fmtSlot(slot.starts_at)}</b>
        <small>{note}</small>
      </span>
      <button type="button" className="evx-link" onClick={onChange}>
        Change
      </button>
    </div>
  );
}

export function fileLabel(src) {
  if (!src) return "";
  if (/supabase\.co\/storage/.test(src)) {
    const name = decodeURIComponent(src.split("/").pop() || "");
    return name.replace(/^(portfolio|resume)-\d+\./, "file.");
  }
  return shortUrl(src);
}

/* ── add / replace a portfolio or resume: upload a file or paste a link ─ */
export function AddFileSheet({ kind, current, onSave, onClose }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(input) {
    setBusy(true);
    setError("");
    try {
      await onSave(kind, input);
      onClose();
    } catch (e) {
      setError(e.message || "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={busy ? undefined : onClose} label={`Add your ${kind}`}>
      <SheetClose onClick={onClose} />
      <h2 style={{ marginBottom: 14 }}>{current ? "Replace" : "Add"} your {kind}</h2>
      <label className="evx-opt">
        <Icon.upload />
        <span>
          {busy ? "Uploading…" : "Upload a file"}
          <small>{kind === "portfolio" ? "PDF, PowerPoint or ZIP" : "PDF or Word"} · up to {MAX_MB} MB</small>
        </span>
        <input
          type="file"
          accept={ACCEPT[kind]}
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) save({ file: f });
          }}
        />
      </label>
      <label className="evx-label" htmlFor="evx-add-link" style={{ marginTop: 14 }}>
        Or paste a link
      </label>
      <input
        id="evx-add-link"
        type="url"
        className="evx-input"
        placeholder="https://"
        value={link}
        onChange={(e) => setLink(e.target.value)}
        disabled={busy}
      />
      <button type="button" className="evx-btn wide" disabled={!isLink(link) || busy} onClick={() => save({ link })}>
        Add link
      </button>
      {error && <p className="evx-err" role="alert">{error}</p>}
    </Sheet>
  );
}

/* ── pick a call time from the open verification slots ───────────────── */
export function CallSheet({ rejected, currentId, onBook, onClose }) {
  const [slots, setSlots] = useState(null);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    supabase
      .from("verification_slots")
      .select("id, starts_at")
      .eq("is_booked", false)
      .gt("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true })
      .limit(12)
      .then(({ data }) => alive && setSlots(data || []));
    return () => {
      alive = false;
    };
  }, []);

  async function book() {
    setBusy(true);
    setError("");
    try {
      await onBook(pick);
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={busy ? undefined : onClose} label="Book a call">
      <SheetClose onClick={onClose} />
      <h2>{rejected ? "Book a call" : "Get verified on a call"}</h2>
      <p>
        {rejected
          ? "We’ll go through your portfolio and what to work on next. Pick a time."
          : "We'll get to know you and go through your work. Pick a time."}
      </p>
      {slots === null ? (
        <div className="evx-spin" />
      ) : slots.length === 0 ? (
        <p className="evx-empty-note">No call times are open right now. Check back soon, or write to content@evolvedesign.academy and we’ll find one.</p>
      ) : (
        <div className="evx-slots">
          {slots.map((s) => (
            <button key={s.id} type="button" aria-pressed={pick?.id === s.id} onClick={() => setPick(s)}>
              {fmtSlot(s.starts_at)}
            </button>
          ))}
        </div>
      )}
      {slots?.length > 0 && (
        <button type="button" className="evx-btn wide" disabled={!pick || busy || pick.id === currentId} onClick={book}>
          {busy ? "Booking…" : "Book call"}
        </button>
      )}
      {error && <p className="evx-err" role="alert">{error}</p>}
    </Sheet>
  );
}
