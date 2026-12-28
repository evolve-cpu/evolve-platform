import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useAppSetting, AI_PROFILE_SETTING } from "../../lib/appSettings";
import { getPortfolioReviewProgress } from "../../lib/portfolioReviewProgress";
import CommunityFeed, { DiscordJoinButton } from "../community/CommunityFeed";
import PortfolioReviewProgramme from "../programmes/PortfolioReviewProgramme";
import MentorshipProgramme from "../programmes/MentorshipProgramme";
import { InvoicePanel } from "../AccountPanel";
import { Confirm, Icon, PageHead } from "./ui";
import { useTalentPool } from "./TalentPool";
import ProfileHome from "./ProfileHome";
import EventsView from "./EventsView";
import ChallengesView from "./ChallengesView";
import EarnView from "./EarnView";
import { useBank } from "./bank";
import NetworkView from "./NetworkView";
import SettingsView from "./SettingsView";
import DevPanel from "./DevPanel";
import { useCelebration, CelebrateSheet } from "./Celebrate";
import { useDevFlags } from "./devFlags";
import "./platform.css";

/**
 * The signed-in platform on phones (< 768px), per the Dec 2026 mobile
 * redesign. Rendered by PublicProfile.jsx in platform mode, which still
 * owns the URL (/app/*), the trial / membership pop-ups and the account
 * actions. Desktop keeps the existing layout.
 *
 *   /app/profile   my profile (journey, level up, talent pool)
 *   /app/events    events, /app/events/:slug one event
 *   /app/community community
 *   /app/challenges challenges, /app/challenges/:slug one challenge
 *   /app/earn      earn with evolve (opened from settings)
 *   /app/network   network — only once approved into the talent pool
 *   /app/settings  settings (the ☰ in the profile header)
 *   /app/grow/portfolio-review, /app/grow/mentorship, /app/account/invoice
 */
export default function MobilePlatform({ appView, evolveReview, mentorshipEnrollment, onLogOut, onDeleteAccount }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const dev = useDevFlags();
  const aiSetting = useAppSetting(AI_PROFILE_SETTING) === true;
  const aiEnabled = dev.ai ? dev.ai === "on" : aiSetting;
  const pool = useTalentPool(user, setUser);
  const bank = useBank(user);
  const approved = pool.status === "approved";

  const programme = appView.programme === "account-menu" || appView.programme === "account" ? null : appView.programme;
  const tab = appView.programme === "account-menu" || appView.programme === "account" ? "settings" : appView.tab;
  const [visited, setVisited] = useState(() => new Set(programme ? [programme] : []));
  useEffect(() => {
    if (programme && !visited.has(programme)) setVisited((s) => new Set(s).add(programme));
  }, [programme, visited]);

  // the old account panels map onto Settings here
  useEffect(() => {
    if (appView.programme === "account-menu" || appView.programme === "account") navigate("/app/settings", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appView.programme]);

  // Network only exists for approved people; phones have no Grow tab (its
  // two programmes are the Level up cards on My profile)
  useEffect(() => {
    if ((tab === "network" && !approved) || (tab === "grow" && !programme)) navigate("/app/profile", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, approved, programme]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, programme, appView.eventSlug, appView.challengeSlug]);

  const [eventsInitial, setEventsInitial] = useState({ tab: "upcoming", attended: false, key: 0 });
  const go = (path) => navigate(path);
  const openProgramme = (id) => go(id === "portfolio-review" ? "/app/grow/portfolio-review" : "/app/grow/mentorship");

  // ── approved: celebrate once, then the Network tab slides in ──
  const cel = useCelebration(approved, user?.id, () => go("/app/network"));
  const arrive = cel.arrive;

  // ── log out / delete confirms ──
  const [confirm, setConfirm] = useState(null); // "logout" | "delete"
  const [busy, setBusy] = useState(false);

  const reviewProgress = getPortfolioReviewProgress(evolveReview);
  const levelUpLabels = {
    reviewLabel: evolveReview ? (reviewProgress?.step === 5 ? "Apply again" : "Continue your review") : undefined,
    mentorLabel: mentorshipEnrollment ? "Continue program" : undefined
  };

  const NAV = [
    ["profile", "My profile", Icon.navProfile, "/app/profile"],
    ["events", "Events", Icon.navEvents, "/app/events"],
    ["community", "Community", Icon.navCommunity, "/app/community"],
    ["challenges", "Challenges", Icon.navChallenges, "/app/challenges"],
    ["network", "Network", Icon.navNetwork, "/app/network"]
  ];

  const toProfile = () => go("/app/profile");

  return (
    <>
      {/* programmes + invoice keep their own (existing) look */}
      {visited.has("portfolio-review") && (
        <div className={programme === "portfolio-review" ? "min-h-screen px-6 pt-8" : "hidden"} style={{ backgroundColor: "#161618" }}>
          <PortfolioReviewProgramme user={user} onBack={toProfile} />
        </div>
      )}
      {visited.has("mentorship") && (
        <div className={programme === "mentorship" ? "min-h-screen px-6 pt-8 pb-8" : "hidden"} style={{ backgroundColor: "#161618" }}>
          <MentorshipProgramme user={user} onBack={toProfile} />
        </div>
      )}
      {visited.has("invoice") && (
        <div className={programme === "invoice" ? "min-h-screen px-6 pt-8 pb-8" : "hidden"} style={{ backgroundColor: "#161618" }}>
          <InvoicePanel onBack={() => go("/app/settings")} />
        </div>
      )}

      <div className="evx" hidden={!!programme}>
        {tab === "profile" && (
          <ProfileHome
            user={user}
            pool={pool}
            aiEnabled={aiEnabled}
            onMenu={() => go("/app/settings")}
            onOpenProgramme={openProgramme}
            levelUpLabels={levelUpLabels}
            onSeeAttended={() => {
              setEventsInitial({ tab: "past", attended: true, key: Date.now() });
              go("/app/events");
            }}
          />
        )}
        {tab === "events" && <EventsView user={user} eventSlug={appView.eventSlug} initial={eventsInitial} onBack={toProfile} />}
        {tab === "community" && (
          <>
            <PageHead title="Community" onBack={toProfile} right={<DiscordJoinButton />} sub="What’s happening on the evolve Discord." />
            <div className="evx-community">
              <CommunityFeed hideHeader />
            </div>
          </>
        )}
        {tab === "earn" && <EarnView user={user} setUser={setUser} bank={bank} onBack={() => go("/app/settings")} />}
        {tab === "challenges" && <ChallengesView slug={appView.challengeSlug} onBack={toProfile} />}
        {tab === "network" && approved && <NetworkView user={user} setUser={setUser} pool={pool} onBack={toProfile} />}
        {tab === "settings" && (
          <SettingsView
            user={user}
            setUser={setUser}
            pool={pool}
            bank={bank}
            onBack={toProfile}
            onEarn={() => go("/app/earn")}
            onInvoices={() => go("/app/account/invoice")}
            onLogOut={() => setConfirm("logout")}
            onDeleteAccount={() => setConfirm("delete")}
          />
        )}

        <nav className="evx-nav" aria-label="Platform">
          {NAV.map(([key, label, Ico, path]) => {
            const isNet = key === "network";
            const on = tab === key || (["settings", "earn"].includes(tab) && key === "profile");
            return (
              <button
                key={key}
                type="button"
                data-cta={`app_tab_${key}`}
                data-tour={key === "profile" ? "nav-earn" : undefined}
                className={`${on ? "on" : ""}${isNet ? ` net${approved ? " shown" : ""}${arrive ? " arrive" : ""}` : ""}`}
                aria-current={on ? "page" : undefined}
                aria-hidden={isNet && !approved ? true : undefined}
                tabIndex={isNet && !approved ? -1 : undefined}
                onClick={() => {
                  if (key === "events") setEventsInitial({ tab: "upcoming", attended: false, key: Date.now() });
                  go(path);
                }}
              >
                <Ico />
                {label}
              </button>
            );
          })}
        </nav>

        <CelebrateSheet cel={cel} />
        {bank.ui}

        {confirm === "logout" && (
          <Confirm
            title="Log out?"
            text="You'll need to sign in again to get back to your profile and programmes."
            confirmLabel="Log out"
            busy={busy}
            onCancel={() => setConfirm(null)}
            onConfirm={async () => {
              setBusy(true);
              await onLogOut();
            }}
          />
        )}
        {confirm === "delete" && (
          <Confirm
            title="Delete your account?"
            text="This permanently removes your profile and everything tied to it. This can't be undone."
            confirmLabel="Delete my account"
            busy={busy}
            onCancel={() => setConfirm(null)}
            onConfirm={async () => {
              setBusy(true);
              await onDeleteAccount();
              setBusy(false);
              setConfirm(null);
            }}
          />
        )}
      </div>
      <DevPanel user={user} />
    </>
  );
}
