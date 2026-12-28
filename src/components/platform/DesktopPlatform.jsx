import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useAppSetting, AI_PROFILE_SETTING } from "../../lib/appSettings";
import { getPortfolioReviewProgress } from "../../lib/portfolioReviewProgress";
import { evolve_yellow_logo } from "../../assets/images/Nav";
import { TrialClockBadge } from "../TrialBadge";
import { useMembership } from "../membership/MembershipProvider";
import CommunityFeed, { DiscordJoinButton } from "../community/CommunityFeed";
import PortfolioReviewProgramme from "../programmes/PortfolioReviewProgramme";
import MentorshipProgramme from "../programmes/MentorshipProgramme";
import { InvoicePanel } from "../AccountPanel";
import { Avatar, Confirm, PageHead } from "./ui";
import { useTalentPool } from "./TalentPool";
import ProfileHome from "./ProfileHome";
import EventsView from "./EventsView";
import ChallengesView from "./ChallengesView";
import EarnView from "./EarnView";
import { maskedAccount, useBank } from "./bank";
import NetworkView from "./NetworkView";
import SettingsView from "./SettingsView";
import DevPanel from "./DevPanel";
import { useDevFlags } from "./devFlags";
import { useCelebration, CelebrateSheet } from "./Celebrate";
import "./platform.css";
import "./desktop.css";

/**
 * The signed-in platform on tablets and desktops (≥ 768px), per the
 * Dec 2026 desktop design ("UI Update Desktop design.html"): a top bar
 * (logo · My profile · Events · Community · Challenges · Network · account
 * menu, which also holds Earn with evolve and Bank details) over wide pages. It reuses the phone views with `desktop` set;
 * desktop.css (scoped to .evd) turns them into the wide layout.
 * PublicProfile.jsx still owns the URL, the trial / membership pop-ups and
 * the account actions, exactly as for MobilePlatform.
 */
export default function DesktopPlatform({ appView, evolveReview, mentorshipEnrollment, onLogOut, onDeleteAccount, trialBar }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const membership = useMembership();
  const { access } = membership;
  const dev = useDevFlags();
  const aiSetting = useAppSetting(AI_PROFILE_SETTING) === true;
  const aiEnabled = dev.ai ? dev.ai === "on" : aiSetting;
  const pool = useTalentPool(user, setUser);
  const bank = useBank(user, true);
  const approved = pool.status === "approved";

  const isAccount = appView.programme === "account-menu" || appView.programme === "account";
  const programme = isAccount ? null : appView.programme;
  const tab = isAccount ? "settings" : appView.tab;
  const [visited, setVisited] = useState(() => new Set(programme ? [programme] : []));
  useEffect(() => {
    if (programme && !visited.has(programme)) setVisited((s) => new Set(s).add(programme));
  }, [programme, visited]);

  useEffect(() => {
    if (isAccount) navigate("/app/settings", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAccount]);

  // Network only once approved; there's no Grow tab (its programmes are
  // the Level up cards on My profile)
  useEffect(() => {
    if ((tab === "network" && !approved) || (tab === "grow" && !programme)) navigate("/app/profile", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, approved, programme]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, programme, appView.eventSlug, appView.challengeSlug]);

  const go = (path) => navigate(path);
  const toProfile = () => go("/app/profile");
  const openProgramme = (id) => go(id === "portfolio-review" ? "/app/grow/portfolio-review" : "/app/grow/mentorship");
  const [eventsInitial, setEventsInitial] = useState({ tab: "upcoming", attended: false, key: 0 });

  const cel = useCelebration(approved, user?.id, () => go("/app/network"));

  // account menu
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const off = (e) => !menuRef.current?.contains(e.target) && setMenu(false);
    const esc = (e) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const [confirm, setConfirm] = useState(null); // "logout" | "delete"
  const [busy, setBusy] = useState(false);

  const reviewProgress = getPortfolioReviewProgress(evolveReview);
  const levelUpLabels = {
    reviewLabel: evolveReview ? (reviewProgress?.step === 5 ? "Apply again" : "Continue your review") : undefined,
    mentorLabel: mentorshipEnrollment ? "Continue program" : undefined
  };

  const NAV = [
    ["profile", "My profile", "/app/profile"],
    ["events", "Events", "/app/events"],
    ["community", "Community", "/app/community"],
    ["challenges", "Challenges", "/app/challenges"],
    ["network", "Network", "/app/network"]
  ];

  return (
    <div className="evx evd">
      <header className="evd-top">
        <Link to="/app/profile" data-cta="app_top_logo" className="logo">
          <img src={evolve_yellow_logo} alt="evolve" />
        </Link>
        <nav className="evd-nav" aria-label="Platform">
          {NAV.map(([key, label, path]) => {
            if (key === "network" && !approved) return null;
            const on = !programme && (tab === key || (tab === "settings" && key === "profile"));
            return (
              <button
                key={key}
                type="button"
                data-cta={`app_tab_${key}`}
                className={`${on ? "on" : ""}${key === "network" && cel.arrive ? " pop" : ""}`}
                aria-current={on ? "page" : undefined}
                onClick={() => {
                  if (key === "events") setEventsInitial({ tab: "upcoming", attended: false, key: Date.now() });
                  go(path);
                }}
              >
                {label}
              </button>
            );
          })}
        </nav>
        <div className="evd-amenu" ref={menuRef}>
          <button type="button" className="evd-ava" aria-label="Account menu" data-tour="nav-earn" aria-haspopup="true" aria-expanded={menu} data-cta="app_account_menu" onClick={() => setMenu((m) => !m)}>
            <Avatar user={user} />
          </button>
          <TrialClockBadge size={16} ending={access.phase === "ended" && access.mode === "payg"} onClick={membership.openTrialStatus} className="clock" />
          {menu && (
            <div className="evd-apop" role="menu">
              <b>{user.name || "evolve designer"}</b>
              <small>{user.email}</small>
              <hr />
              <button type="button" role="menuitem" data-cta="app_account_earn" onClick={() => (setMenu(false), go("/app/earn"))}>
                Earn with evolve
              </button>
              <button type="button" role="menuitem" data-cta="app_account_bank" onClick={() => (setMenu(false), bank.edit())}>
                Bank details
                <small>{bank.details ? maskedAccount(bank.details) : "Add to receive rewards"}</small>
              </button>
              <button type="button" role="menuitem" onClick={() => (setMenu(false), go("/app/settings"))}>
                Account details
              </button>
              <button type="button" role="menuitem" onClick={() => (setMenu(false), membership.openTrialStatus?.())}>
                Plan and membership
              </button>
              <button type="button" role="menuitem" onClick={() => (setMenu(false), go("/app/account/invoice"))}>
                Invoices
              </button>
              <a role="menuitem" href="mailto:content@evolvedesign.academy" onClick={() => setMenu(false)}>
                Help &amp; support
              </a>
              <button type="button" role="menuitem" onClick={() => (setMenu(false), setConfirm("logout"))}>
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      {!programme && trialBar}

      {/* programmes + invoice keep their own (existing) look */}
      {visited.has("portfolio-review") && (
        <div className={programme === "portfolio-review" ? "evd-wrap evd-pgm" : "hidden"}>
          <PortfolioReviewProgramme user={user} onBack={toProfile} />
        </div>
      )}
      {visited.has("mentorship") && (
        <div className={programme === "mentorship" ? "evd-wrap evd-pgm" : "hidden"}>
          <MentorshipProgramme user={user} onBack={toProfile} />
        </div>
      )}
      {visited.has("invoice") && (
        <div className={programme === "invoice" ? "evd-wrap evd-pgm" : "hidden"}>
          <InvoicePanel onBack={() => go("/app/settings")} />
        </div>
      )}

      <main className={`evd-page evd-${tab}`} hidden={!!programme}>
        {tab === "profile" && (
          <ProfileHome
            desktop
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
        {tab === "events" && <EventsView desktop user={user} eventSlug={appView.eventSlug} initial={eventsInitial} onBack={toProfile} />}
        {tab === "community" && (
          <>
            <PageHead title="Community" right={<DiscordJoinButton />} sub="What’s happening on the evolve Discord." />
            <div className="evx-community">
              <CommunityFeed hideHeader filterMenu />
            </div>
          </>
        )}
        {tab === "earn" && <EarnView desktop user={user} setUser={setUser} bank={bank} onBack={() => go("/app/settings")} />}
        {tab === "challenges" && <ChallengesView desktop slug={appView.challengeSlug} onBack={toProfile} />}
        {tab === "network" && approved && <NetworkView desktop user={user} setUser={setUser} pool={pool} onBack={toProfile} />}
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
      </main>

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
      <DevPanel user={user} />
    </div>
  );
}
