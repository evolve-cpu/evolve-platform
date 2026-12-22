import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCo } from "./CompanyApp";
import { COLORS, fmtDay, fmtTime, fmtWhen, loadEvents, setReserved } from "./lib";
import { isEventOver } from "../../lib/events";
import { I, Spinner } from "./ui";
import { useCoFlags } from "./devFlags";
import { SAMPLE_EVENTS, SAMPLE_GOING, isSample } from "./sample";

const TYPES = [
  ["all", "All"],
  ["Webinar", "Webinar"],
  ["AMA", "AMA"],
  ["Workshop", "Workshop"],
  ["Panel Discussion", "Panel"]
];
const EMOJI = { Webinar: "🧭", AMA: "🎙️", Workshop: "🛠️", "Panel Discussion": "🗣️" };

/* one shared copy of events + my spots, for the list, the detail and Community */
let store = { userId: null, data: null, loading: false };
const subs = new Set();
const emit = () => subs.forEach((f) => f());
function setStore(patch) {
  store = { ...store, ...patch };
  emit();
}
export function useEventsData(userId) {
  const flags = useCoFlags();
  const snap = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => store
  );
  useEffect(() => {
    if (store.userId === userId && (store.data || store.loading)) return;
    setStore({ userId, loading: true, data: null });
    loadEvents(userId)
      .then((data) => setStore({ data, loading: false }))
      .catch(() => setStore({ data: { events: [], mine: {}, going: {} }, loading: false }));
  }, [userId]);
  // Test flows → Events: sample spots live only in this browser
  if (flags.ev === "sample")
    return {
      events: SAMPLE_EVENTS,
      mine: snap.sampleMine || {},
      going: SAMPLE_GOING,
      setMine: (id, status) => setStore({ sampleMine: { ...(store.sampleMine || {}), [id]: status } })
    };
  if (flags.ev === "empty") return { events: [], mine: {}, going: {}, setMine: () => {} };
  return {
    ...(snap.data || { events: null, mine: {}, going: {} }),
    setMine: (id, status) =>
      setStore({ data: { ...store.data, mine: { ...store.data.mine, [id]: status } } })
  };
}

const colorOf = (e) => COLORS[(e.slug || e.id).length % COLORS.length];
function Banner({ e, big }) {
  const style = e.cover_image_url ? { backgroundImage: `url(${e.cover_image_url})` } : { background: colorOf(e) };
  if (big)
    return (
      <div className={`dcardbig${e.cover_image_url ? " photo" : ""}`} style={{ ...style, minHeight: 190 }}>
        {!e.cover_image_url && <span className="ini" style={{ fontSize: 72 }}>{EMOJI[e.event_type] || "✨"}</span>}
        <h2 style={{ fontSize: 24, lineHeight: "28px" }}>{e.title}</h2>
        {e.speaker_name && <p>{[e.speaker_name, e.speaker_title].filter(Boolean).join(" · ")}</p>}
      </div>
    );
  return (
    <div className="ban" style={style}>
      <span className="chip">{e.event_type === "Panel Discussion" ? "Panel" : e.event_type || "Event"}</span>
      {!e.cover_image_url && (EMOJI[e.event_type] || "✨")}
    </div>
  );
}

export default function Events() {
  const { user, avatar } = useCo();
  const navigate = useNavigate();
  const { events, mine } = useEventsData(user.id);
  const [tab, setTab] = useState("up");
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState(false);

  const list = useMemo(() => {
    if (!events) return [];
    const query = q.trim().toLowerCase();
    return events
      .filter((e) => (tab === "past" ? isEventOver(e) : !isEventOver(e)))
      .filter((e) => type === "all" || e.event_type === type)
      .filter((e) => !query || `${e.title} ${e.speaker_name || ""}`.toLowerCase().includes(query))
      .sort((a, b) => (tab === "past" ? new Date(b.start_time) - new Date(a.start_time) : new Date(a.start_time) - new Date(b.start_time)));
  }, [events, tab, type, q]);

  return (
    <div>
      <div className="tb">
        <h2>Events</h2>
        {avatar}
      </div>
      <p className="subt">Webinars, AMAs and live sessions from the evolve community.</p>
      <div className="seg" role="tablist">
        {[
          ["up", "Upcoming"],
          ["past", "Past"]
        ].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="tools">
        <label className="search">
          {I.search}
          <input type="search" placeholder="Search events" aria-label="Search events" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button type="button" className="fbtn" aria-expanded={filters} aria-label="Filter events" onClick={() => setFilters((f) => !f)}>
          {I.filter}
        </button>
      </div>
      {filters && (
        <div className="pills">
          {TYPES.map(([k, l]) => (
            <button key={k} type="button" className="pill" aria-pressed={type === k} onClick={() => setType(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {!events ? (
        <div className="empty">
          <Spinner />
        </div>
      ) : (
        <div className="ev-grid">
          {list.length ? (
            list.map((e) => (
              <button key={e.id} type="button" className="evc" onClick={() => navigate(`/companies/app/events/${e.id}`)}>
                <Banner e={e} />
                <div className="bd">
                  <h3>{e.title}</h3>
                  {e.speaker_name && <small>{[e.speaker_name, e.speaker_title].filter(Boolean).join(" · ")}</small>}
                  <small>
                    {fmtWhen(e.start_time)}
                    {mine[e.id] === "registered" && (
                      <>
                        {" · "}
                        <b>You’re in</b>
                      </>
                    )}
                    {mine[e.id] === "pending" && " · Requested"}
                  </small>
                </div>
              </button>
            ))
          ) : (
            <div className="empty">
              <h3>{tab === "up" ? "Nothing coming up" : "No past events"}</h3>
              <p>{tab === "up" ? "New sessions are added all the time." : "Sessions you can catch up on will show here."}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function EventDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, toast } = useCo();
  const { events, mine, going, setMine } = useEventsData(user.id);
  const [busy, setBusy] = useState(false);
  const close = () => navigate("/companies/app/events");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const e = events?.find((x) => x.id === id);
  const missing = !!events && !e;
  useEffect(() => {
    if (missing) close();
  }, [missing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!e) return null;

  const past = isEventOver(e);
  const status = mine[e.id];
  const isIn = status === "registered" || status === "pending";
  const mins = e.end_time ? Math.round((new Date(e.end_time) - new Date(e.start_time)) / 60000) : null;
  const count = going[e.id] || 0;

  async function act() {
    if (isSample(e.id)) {
      if (past) return toast("Sample event: real ones open their recording");
      const s = isIn ? "cancelled" : "registered";
      setMine(e.id, s);
      toast(s === "cancelled" ? "Spot released" : "You’re in. See you there");
      return;
    }
    if (past) {
      window.open(`/events/${e.slug}`, "_blank", "noopener");
      return;
    }
    setBusy(true);
    try {
      const s = await setReserved(user.id, e.id, !isIn, status);
      setMine(e.id, s);
      toast(s === "cancelled" ? "Spot released" : s === "pending" ? "Request sent. We’ll confirm your spot" : "You’re in. See you there");
    } catch (ex) {
      if (/payment/i.test(ex.message)) {
        toast("This is a paid session. Opening the event page");
        window.open(`/events/${e.slug}`, "_blank", "noopener");
      } else toast(ex.message);
    }
    setBusy(false);
  }

  return (
    <div className="dview" role="dialog" aria-modal="true" aria-label="Event">
      <div className="dtop">
        <div className="dinner">
          <button type="button" className="back" onClick={close} aria-label="Back">
            {I.back}
          </button>
        </div>
      </div>
      <div className="dbody">
        <div className="dinner">
          <Banner e={e} big />
          <div className="evd">
            <div>
              {I.cal}
              <span>
                {fmtDay(e.start_time)} · {fmtTime(e.start_time)}
                {mins ? ` · ${mins} min` : ""}
              </span>
            </div>
            <div>
              {I.video}
              <span>Online</span>
            </div>
            {count > 0 && (
              <div>
                {I.people}
                <span>
                  {count} {past ? "attended" : "going"}
                </span>
              </div>
            )}
          </div>
          {e.description && (
            <section className="block">
              <h4>About this session</h4>
              <p className="prose">{e.description}</p>
            </section>
          )}
          {e.speaker_bio && (
            <section className="block">
              <h4>About {e.speaker_name || "the speaker"}</h4>
              <p className="prose">{e.speaker_bio}</p>
            </section>
          )}
          {isIn && !past && (
            <p className="fine">
              {status === "pending"
                ? "This session needs approval. We’ll email you once your spot is confirmed."
                : `We’ll email the joining link to ${user.email} before it starts.`}
            </p>
          )}
        </div>
      </div>
      <div className="dfoot">
        <div className="dinner">
          <button type="button" className={`btn-primary${isIn && !past ? " muted" : ""}`} onClick={act} disabled={busy}>
            {busy ? <Spinner /> : past ? "Watch recording" : status === "pending" ? "Requested · Cancel" : isIn ? "You’re in · Cancel spot" : "Reserve my spot"}
          </button>
        </div>
      </div>
    </div>
  );
}
