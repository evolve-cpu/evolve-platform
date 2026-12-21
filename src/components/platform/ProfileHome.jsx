import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { isEventOver } from "../../lib/events";
import { TrialClockBadge } from "../TrialBadge";
import { useMembership } from "../membership/MembershipProvider";
import { ProfileTabPane } from "../AccountPanel";
import { Avatar, Icon, roleLines } from "./ui";
import { LevelUpGrid, TalentPoolSection } from "./TalentPool";

/* Journey on evolve: what they've actually been to. Webinars and panels
   count as webinars, workshops as activities, Typetober as the challenge. */
function useJourneyStats(userId) {
  const [stats, setStats] = useState({ webinar: 0, ama: 0, activity: 0, challenge: 0 });
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: regs } = await supabase.from("event_registrations").select("event_id").eq("user_id", userId).eq("status", "registered");
      const ids = (regs || []).map((r) => r.event_id);
      const { data: events } = ids.length ? await supabase.from("events").select("id, event_type, start_time, end_time").in("id", ids) : { data: [] };
      const { count: challenge } = await supabase
        .from("typetober_submissions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "success");
      if (!alive) return;
      // started (or over) = they could have been there
      const been = (events || []).filter((e) => new Date(e.start_time) <= new Date() || isEventOver(e));
      setStats({
        webinar: been.filter((e) => e.event_type === "Webinar" || e.event_type === "Panel Discussion").length,
        ama: been.filter((e) => e.event_type === "AMA").length,
        activity: been.filter((e) => e.event_type === "Workshop").length,
        challenge: challenge ? 1 : 0,
      });
    })();
    return () => {
      alive = false;
    };
  }, [userId]);
  return stats;
}

export default function ProfileHome({ user, pool, aiEnabled, onMenu, onOpenProgramme, onSeeAttended, levelUpLabels, desktop = false }) {
  const membership = useMembership();
  const { access } = membership;
  const stats = useJourneyStats(user.id);
  const [mini, setMini] = useState(false);
  const lines = roleLines(user);

  // once the big centred header scrolls away, a slim one takes its place
  useEffect(() => {
    if (desktop) return;
    const onScroll = () => setMini(window.scrollY > 200);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [desktop]);

  const rejected = pool.status === "rejected";

  return (
    <div className="evx-home">
      {desktop ? (
        <header className="evd-idrow">
          <span className="evx-av">
            <span className="ring">{user.avatar_url ? <img src={user.avatar_url} alt="" /> : <InitialsOf name={user.name} />}</span>
          </span>
          <div>
            <h1>{user.name || "evolve designer"}</h1>
            {user.email && <p>{user.email}</p>}
            {lines.length > 0 && <p>{lines.join(" · ")}</p>}
          </div>
        </header>
      ) : (
        <>
          <div className={`evx-mini${mini ? " show" : ""}`} aria-hidden={!mini} inert={mini ? undefined : ""}>
            <Avatar user={user} />
            <b>{user.name || "evolve designer"}</b>
            <button type="button" className="evx-iconbtn" aria-label="Settings" onClick={onMenu}>
              <Icon.menu />
            </button>
          </div>

          <header className="evx-hero">
            <button type="button" className="evx-iconbtn menu" aria-label="Settings" data-cta="app_profile_menu" onClick={onMenu}>
              <Icon.menu />
            </button>
            <span className="evx-av">
              <span className="ring">{user.avatar_url ? <img src={user.avatar_url} alt="" /> : <InitialsOf name={user.name} />}</span>
              <TrialClockBadge size={26} ending={access.phase === "ended" && access.mode === "payg"} onClick={membership.openTrialStatus} className="clock" />
            </span>
            <div>
              <h1>{user.name || "evolve designer"}</h1>
              {lines.length > 0 && (
                <p className="who-line">
                  {lines.map((l) => (
                    <span key={l}>{l}</span>
                  ))}
                </p>
              )}
            </div>
          </header>
        </>
      )}

      <section className="evx-sec">
        <h4>Journey on evolve</h4>
        <button type="button" className="evx-stat" aria-label="See events you attended" data-cta="app_profile_journey" onClick={onSeeAttended}>
          <ul>
            <li>
              <b>{stats.webinar}</b>
              <span>Webinar</span>
            </li>
            <li>
              <b>{stats.ama}</b>
              <span>AMA</span>
            </li>
            <li>
              <b>{stats.activity}</b>
              <span>Activities</span>
            </li>
            <li>
              <b>{stats.challenge}</b>
              <span>Challenge</span>
            </li>
          </ul>
          <Icon.arrow />
        </button>
      </section>

      {/* Get discovered first, Level up under it (Dec 2026 refinements) */}
      <TalentPoolSection pool={pool} onOpenProgramme={onOpenProgramme} levelUpLabels={levelUpLabels} />

      {!rejected && (
        <section className="evx-sec">
          <h4>Level up</h4>
          <LevelUpGrid onOpen={onOpenProgramme} {...levelUpLabels} />
        </section>
      )}

      {/* AI profile — switched off from the admin panel while the AI is
          being tuned (app_settings.ai_profile_building_enabled) */}
      {aiEnabled && (
        <section className="evx-sec">
          <h4>AI profile</h4>
          <ProfileTabPane user={user} aiOnly />
        </section>
      )}
    </div>
  );
}

function InitialsOf({ name }) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
