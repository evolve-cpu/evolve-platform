import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { callTime, isFreeEmail, loadCompany, loadIntros, loadShortlist, loadTalent, setShortlisted } from "./lib";
import { I, Pic, Spinner, ToastHost, useToast } from "./ui";
import Setup from "./Setup";
import Home from "./Home";
import Events, { EventDetail } from "./Events";
import Community from "./Community";
import Network, { DesignerDetail } from "./Network";
import ProfilePanel from "./ProfilePanel";
import { CallSheet } from "./Sheets";
import CoDevPanel from "./DevPanel";
import { setCoFlag, useCoFlags } from "./devFlags";
import { SAMPLE_SLOTS, SAMPLE_TALENT, isSample } from "./sample";
import "./companies.css";

/**
 * evolve for companies — the signed-in app, at /companies/app/*.
 *
 *   /companies/app                 home (company profile, clients, testimonials)
 *   /companies/app/events[/:id]    events, one event
 *   /companies/app/community       community
 *   /companies/app/network[/:id]   talent pool, one designer (shortlist, intro)
 *
 * Signed out → /companies. Signed in without a company yet → Setup.
 * Ported from evolve_corporate_mobile_flow.html; data lives in the tables
 * from supabase/migrations/corporate_app.sql.
 */
const Ctx = createContext(null);
export const useCo = () => useContext(Ctx);

export default function CompanyApp() {
  const { user, authLoading, logout } = useAuth();
  const flags = useCoFlags();
  const [state, setState] = useState({ loading: true, error: "", company: null, member: null });

  const reload = useCallback(async () => {
    if (!user) return;
    try {
      const { company, member } = await loadCompany(user.id);
      setState({ loading: false, error: "", company, member });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, [user]);

  useEffect(() => {
    document.title = "evolve for companies";
  }, []);
  useEffect(() => {
    if (user) reload();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (authLoading || (user && state.loading)) {
    return (
      <div className="cx">
        <div className="center-load">
          <Spinner />
        </div>
      </div>
    );
  }
  if (!user || isFreeEmail(user.email)) return <Navigate to="/companies" replace />;

  if (state.error) {
    return (
      <div className="cx">
        <div className="center-load" style={{ padding: 24, textAlign: "center" }}>
          <div>
            <p style={{ color: "#fff", fontWeight: 700, fontSize: 18, margin: "0 0 6px" }}>Couldn’t load your company</p>
            <p style={{ margin: "0 0 16px" }}>{state.error}</p>
            <button type="button" className="btn-primary" style={{ width: "auto" }} onClick={reload}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Test flows → "Setup screens": a dry run that saves nothing
  if (flags.setup) {
    const done = () => setCoFlag("setup", null);
    return (
      <>
        <Setup user={user} preview onDone={done} onLogout={done} />
        <div className="cx" style={{ minHeight: 0 }}>
          <CoDevPanel companyId={state.company?.id} />
        </div>
      </>
    );
  }
  if (!state.company) return <Setup user={user} onDone={reload} onLogout={logout} />;

  return (
    <ToastHost>
      <Shell
        user={user}
        company={state.company}
        member={state.member}
        setCompany={(company) => setState((s) => ({ ...s, company }))}
        setMember={(member) => setState((s) => ({ ...s, member }))}
        logout={logout}
      />
    </ToastHost>
  );
}

const TABS = [
  ["", "Home", I.home],
  ["events", "Events", I.events],
  ["community", "Community", I.community],
  ["network", "Network", I.network]
];

function Shell({ user, company: realCompany, member, setCompany, setMember, logout }) {
  const toast = useToast();
  const flags = useCoFlags();
  // Test flows overrides (localhost only, never saved)
  const company = flags.ver ? { ...realCompany, verification_status: flags.ver } : realCompany;
  const [sampleShort, setSampleShort] = useState([]);
  const [sampleIntros, setSampleIntros] = useState([]);
  const navigate = useNavigate();
  const location = useLocation();
  const [menu, setMenu] = useState(false);
  const [shrunk, setShrunk] = useState(false);
  const [talent, setTalent] = useState(null);
  const [talentErr, setTalentErr] = useState("");
  const [shortlist, setShortlist] = useState([]);
  const [intros, setIntros] = useState([]);
  const [callAt, setCallAt] = useState(null);
  const [callOpen, setCallOpen] = useState(false);

  useEffect(() => {
    loadTalent().then(setTalent).catch((e) => {
      setTalent([]);
      setTalentErr(e.message);
    });
    loadShortlist(company.id).then(setShortlist).catch(() => {});
    loadIntros(company.id).then(setIntros).catch(() => {});
  }, [company.id]);

  useEffect(() => {
    if (realCompany.verification_status === "booked") callTime().then(setCallAt);
  }, [realCompany.verification_status, realCompany.verification_slot_id]);

  // collapse the title bar / tab bar on scroll (mockup's "shrunk")
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setShrunk((on) => (!on && y > 40 ? true : on && y < 10 ? false : on));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setShrunk(false);
  }, [location.pathname]);

  const toggleShort = useCallback(
    async (designerId) => {
      if (isSample(designerId)) {
        const on = !sampleShort.includes(designerId);
        setSampleShort((l) => (on ? [...l, designerId] : l.filter((x) => x !== designerId)));
        toast(on ? "Saved to shortlist" : "Removed from shortlist");
        return;
      }
      const on = !shortlist.includes(designerId);
      setShortlist((l) => (on ? [...l, designerId] : l.filter((x) => x !== designerId)));
      toast(on ? "Saved to shortlist" : "Removed from shortlist");
      try {
        await setShortlisted(company.id, user.id, designerId, on);
      } catch (e) {
        setShortlist((l) => (on ? l.filter((x) => x !== designerId) : [...l, designerId]));
        toast("Couldn’t save that. Try again.");
      }
    },
    [shortlist, sampleShort, company.id, user.id, toast]
  );

  const sampleNet = flags.net === "sample";
  const talentView = sampleNet ? SAMPLE_TALENT : flags.net === "empty" ? [] : talent;
  const shortView = sampleNet ? sampleShort : shortlist;
  const introsView = (sampleNet ? sampleIntros : intros).map((r) => (flags.intro ? { ...r, status: flags.intro } : r));
  const callAtView = callAt || (company.verification_status === "booked" ? SAMPLE_SLOTS[0].starts_at : null);

  const value = {
    user,
    company,
    member,
    // a booked / verified override stays an override: don't write it back
    setCompany: (c) => setCompany(flags.ver ? { ...c, verification_status: realCompany.verification_status } : c),
    setMember,
    talent: talentView,
    talentErr: sampleNet ? "" : talentErr,
    shortlist: shortView,
    toggleShort,
    intros: introsView,
    addIntro: (r) => (isSample(r.designer_id) ? setSampleIntros : setIntros)((l) => [...l, r]),
    callAt: callAtView,
    openCall: () => setCallOpen(true),
    openMenu: () => setMenu(true),
    logout: async () => {
      await logout();
      navigate("/companies", { replace: true });
    },
    toast
  };

  const avatar = (
    <button type="button" className="menu-btn" onClick={() => setMenu(true)} aria-label="Profile">
      <Pic src={member?.avatar_url} text={member?.full_name || user.email} />
    </button>
  );

  return (
    <Ctx.Provider value={{ ...value, avatar }}>
      <div className={`cx cx-app${shrunk ? " shrunk" : ""}`}>
        <main className="main">
          <Routes>
            <Route index element={<Home />} />
            <Route path="events" element={<Events />} />
            <Route path="events/:id" element={<><Events /><EventDetail /></>} />
            <Route path="community" element={<Community />} />
            <Route path="network" element={<Network />} />
            <Route path="network/:id" element={<><Network /><DesignerDetail /></>} />
            <Route path="*" element={<Navigate to="/companies/app" replace />} />
          </Routes>
        </main>

        <nav className="bottom-nav" aria-label="Main">
          <div className="side-brand">
            <img src="/images/evolve-logo.svg" alt="" />
            <div>
              evolve
              <small>for companies</small>
            </div>
          </div>
          {TABS.map(([path, label, icon]) => (
            <NavLink
              key={label}
              to={`/companies/app${path ? `/${path}` : ""}`}
              end={!path}
              className={({ isActive }) => `nav-item${isActive ? " on" : ""}`}
            >
              {icon}
              {label}
              {path === "network" && shortView.length > 0 && <i>{shortView.length}</i>}
            </NavLink>
          ))}
        </nav>

        <ProfilePanel open={menu} onClose={() => setMenu(false)} />
        <CallSheet open={callOpen} onClose={() => setCallOpen(false)} />
        <CoDevPanel companyId={company.id} />
      </div>
    </Ctx.Provider>
  );
}
