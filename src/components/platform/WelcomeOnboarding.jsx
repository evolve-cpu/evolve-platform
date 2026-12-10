import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { useAuth } from "../../hooks/useAuth";
import { evolve_yellow_with_name, signin_left_pannel } from "../../assets/images/Nav";
import { setDevFlag } from "./devFlags";
import { Avatar, Icon, greetingName } from "./ui";
import "./platform.css";

/**
 * First screen after signing in (PlatformApp.jsx shows it until
 * profiles.career_stage is set): logo, avatar, "Hey <name> 👋", then
 * Studying / Working. Email sign-ups only give us an address, so the name
 * is guessed from it and a pencil lets them correct it right here.
 *
 * career_stage is its own column, not profiles.role — role === "student"
 * unlocks student pricing, which still needs a student ID at checkout.
 *
 * Desktop (≥ 900px) puts the sign-in page's picture on the left.
 * `preview` (localhost test panel) shows it again without saving anything.
 */
export default function WelcomeOnboarding({ preview = false }) {
  const { user, setUser } = useAuth();
  const guess = greetingName(user);
  const [name, setName] = useState(guess.name);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(guess.name);
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState("");

  function saveName(e) {
    e?.preventDefault();
    const v = draft.trim();
    if (v) setName(v);
    setEditing(false);
  }

  async function choose(stage) {
    if (picked) return;
    setPicked(stage);
    setError("");
    if (preview) {
      setTimeout(() => setDevFlag("welcome", null), 450);
      return;
    }
    const patch = { career_stage: stage, career_stage_at: new Date().toISOString() };
    // a guessed name gets replaced by the cleaned-up / corrected one
    if (guess.assumed && name.trim() && name.trim() !== user.name) patch.name = name.trim();
    const { data, error: err } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", user.id)
      .select("career_stage, name")
      .maybeSingle();
    if (err || !data?.career_stage) {
      setPicked(null);
      setError("Couldn't save that. Check your connection and try again.");
      return;
    }
    // short beat so the selected card registers before the platform appears
    setTimeout(() => setUser((u) => (u ? { ...u, career_stage: data.career_stage, name: data.name ?? u.name } : u)), 350);
  }

  const shownUser = { ...user, name };

  return (
    <div className="evx evx-ob-split">
      <div className="evx-ob-art" aria-hidden="true">
        <img src={signin_left_pannel} alt="" />
      </div>
      <div className={`evx-ob${picked ? " picked" : ""}`}>
        <Avatar user={shownUser} />

        {editing ? (
          <form className="evx-ob-name" onSubmit={saveName}>
            <input
              className="evx-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Your name"
              autoFocus
              maxLength={60}
            />
            <button type="submit" className="evx-btn" disabled={!draft.trim()}>
              Save
            </button>
          </form>
        ) : (
          <h1 className="evx-ob-title">
            Hey {name || "there"} 👋
            {guess.assumed && (
              <button
                type="button"
                className="pen"
                aria-label="Change your name"
                data-cta="app_welcome_edit_name"
                onClick={() => {
                  setDraft(name);
                  setEditing(true);
                }}
              >
                <Icon.pen />
              </button>
            )}
          </h1>
        )}
        <p className="evx-ob-sub">Welcome to evolve</p>

        <div className="evx-ob-cards">
          <button
            type="button"
            className={`evx-ob-card${picked === "student" ? " sel" : ""}`}
            data-cta="app_welcome_studying"
            onClick={() => choose("student")}
            disabled={editing}
          >
            <b>Studying</b>
            <small>Currently enrolled in a school or college</small>
            <Icon.arrow className="arrow" />
          </button>
          <button
            type="button"
            className={`evx-ob-card${picked === "working" ? " sel" : ""}`}
            data-cta="app_welcome_working"
            onClick={() => choose("working")}
            disabled={editing}
          >
            <b>Working</b>
            <small>In a job, freelancing or looking for work</small>
            <Icon.arrow className="arrow" />
          </button>
        </div>
        {error && <p className="evx-err" role="alert">{error}</p>}
        {preview && <p className="evx-note" style={{ textAlign: "center" }}>Test preview: picking a card won’t save anything.</p>}
        <img className="evx-ob-brand" src={evolve_yellow_with_name} alt="evolve" />
      </div>
    </div>
  );
}
