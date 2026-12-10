import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import { isEventOver, isEventLive, collapseSeries, isTypetoberLive, TYPETOBER_EVENT } from "../../lib/events";
import EventDetail from "../../pages/EventDetail";
import { Icon, PageHead, Sheet, SheetClose } from "./ui";

const TYPES = [
  ["all", "All"],
  ["Webinar", "Webinar"],
  ["AMA", "AMA"],
  ["Workshop", "Workshop"],
  ["Panel Discussion", "Panel discussion"]
];
const THUMB_COLORS = ["#A35BFB", "#DF0586", "#01F1D9", "#FFB14F"];

function fmtDay(iso) {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", weekday: "short", month: "short", day: "numeric" });
}
function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
}

/**
 * Events tab. `tab` / `attendedOnly` come from MobilePlatform so the
 * "Journey on evolve" card can open Past → Attended directly. One event
 * opens at /app/events/:slug (EventDetail, embedded) where booking and
 * payment happen exactly as before.
 */
export default function EventsView({ user, eventSlug, initial, onBack, desktop = false }) {
  const [events, setEvents] = useState(null);
  const [mine, setMine] = useState(() => new Set());
  const [tab, setTab] = useState(initial?.tab || "upcoming");
  const [type, setType] = useState("all");
  const [attended, setAttended] = useState(!!initial?.attended);
  const [q, setQ] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);

  // a new request from the journey card / nav (initial.key changes)
  useEffect(() => {
    if (!initial) return;
    setTab(initial.tab || "upcoming");
    setAttended(!!initial.attended);
    setType("all");
    setQ("");
  }, [initial?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    supabase
      .from("events")
      .select("*")
      .eq("status", "published")
      .order("start_time", { ascending: true })
      .then(({ data }) => alive && setEvents(data || []));
    supabase
      .from("event_registrations")
      .select("event_id")
      .eq("user_id", user.id)
      .eq("status", "registered")
      .then(({ data }) => alive && setMine(new Set((data || []).map((r) => r.event_id))));
    return () => {
      alive = false;
    };
  }, [user.id]);

  const isPast = tab === "past";
  const query = q.trim().toLowerCase();
  const list = useMemo(() => {
    if (!events) return [];
    const rows = events
      .filter((e) => (isPast ? isEventOver(e) : !isEventOver(e)))
      .filter((e) => type === "all" || e.event_type === type)
      .filter((e) => !isPast || !attended || mine.has(e.id))
      .filter((e) => !query || e.title?.toLowerCase().includes(query) || e.speaker_name?.toLowerCase().includes(query))
      .sort((a, b) =>
        isPast
          ? new Date(b.start_time) - new Date(a.start_time)
          : Number(isEventLive(b)) - Number(isEventLive(a)) || new Date(a.start_time) - new Date(b.start_time)
      );
    return isPast ? rows : collapseSeries(rows);
  }, [events, isPast, type, attended, mine, query]);

  if (eventSlug) {
    return (
      <div className="evx-embed">
        <EventDetail embedded slug={eventSlug} />
      </div>
    );
  }

  // the soonest upcoming event leads as a big card when nothing's filtered
  const hero = !isPast && type === "all" && !query && list.length ? list[0] : null;
  const rows = hero ? list.slice(1) : list;
  const showTypetober = !isPast && type === "all" && isTypetoberLive() && (!query || "typetober".includes(query));
  const picked = [type !== "all" ? TYPES.find((t) => t[0] === type)[1] : "", isPast && attended ? (type !== "all" ? "attended" : "Attended") : ""].filter(Boolean);

  return (
    <div>
      <PageHead title="Events" onBack={onBack} sub={desktop ? "Webinar, AMA and live sessions from the evolve community." : undefined} />
      <div className="evx-tabs" role="tablist">
        {["upcoming", "past"].map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? "on" : ""}
            data-cta={`app_events_tab_${t}`}
            onClick={() => {
              setTab(t);
              setQ("");
              setType("all");
              setAttended(false);
            }}
          >
            {t === "upcoming" ? "Upcoming" : "Past"}
          </button>
        ))}
      </div>

      <div className={desktop ? "evd-tools" : undefined}>
        <div className="evx-search">
          <Icon.search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" aria-label="Search events" />
          {!desktop && (
            <button type="button" className={`evx-filter-btn${picked.length ? " has" : ""}`} onClick={() => setFilterOpen(true)} data-cta="app_events_filter">
              <Icon.filter />
              {picked.join(", ") || "Filter"}
            </button>
          )}
        </div>
        {desktop && (
          <div className="evx-chips">
            {TYPES.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={type === value} className={type === value ? "on" : ""} onClick={() => setType(value)}>
                {label}
              </button>
            ))}
            {isPast && (
              <button type="button" aria-pressed={attended} className={attended ? "on" : ""} onClick={() => setAttended((a) => !a)}>
                Attended
              </button>
            )}
          </div>
        )}
      </div>

      <div className="evx-feed">
        {showTypetober && (
          <Link to={TYPETOBER_EVENT.path} className="evx-row evx-challenge" data-cta="app_events_typetober">
            <span className="thumb">
              <img src={TYPETOBER_EVENT.thumb} alt="" />
            </span>
            <span className="body">
              <span className="w">
                <i className="evx-live" /> <span style={{ color: "#DF0586" }}>Live now</span> · Oct 1 – 31 · Challenge
              </span>
              <span className="t" style={{ display: "block" }}>{TYPETOBER_EVENT.title}</span>
              <span className="d">{TYPETOBER_EVENT.description}</span>
            </span>
          </Link>
        )}

        {events === null ? (
          <div className="evx-spin" />
        ) : (
          <>
            {hero && <HeroCard ev={hero} going={mine.has(hero.id)} />}
            {rows.map((ev, i) => (
              <EventRow key={ev.id} ev={ev} index={i} isPast={isPast} went={mine.has(ev.id)} />
            ))}
            {!hero && rows.length === 0 && !showTypetober && (
              <p className="evx-none">
                {query
                  ? `No events match “${q.trim()}” right now.`
                  : isPast
                    ? attended
                      ? "You haven’t been to an event yet."
                      : "No past events yet."
                    : "No upcoming events right now. Check back soon."}
              </p>
            )}
          </>
        )}
      </div>

      {filterOpen && (
        <FilterSheet
          isPast={isPast}
          type={type}
          attended={attended}
          count={(t, a) =>
            (events || []).filter(
              (e) =>
                (isPast ? isEventOver(e) : !isEventOver(e)) &&
                (t === "all" || e.event_type === t) &&
                (!isPast || !a || mine.has(e.id)) &&
                (!query || e.title?.toLowerCase().includes(query))
            ).length
          }
          onApply={(t, a) => {
            setType(t);
            setAttended(a);
            setFilterOpen(false);
          }}
          onClose={() => setFilterOpen(false)}
        />
      )}
    </div>
  );
}

function HeroCard({ ev, going }) {
  const photo = ev.cover_image_url;
  const live = isEventLive(ev);
  return (
    <Link to={`/app/events/${ev.slug}`} className="evx-hero-ev" data-cta="app_events_hero">
      <span className={`banner${photo ? " photo" : ev.event_type === "AMA" ? " ama" : ""}`}>
        {photo ? (
          <img src={photo} alt="" loading="lazy" />
        ) : (
          <>
            <span className="tag">{ev.event_type === "AMA" ? "🤚 Ask me anything" : ev.event_type || "Webinar"}</span>
            <span className="txt">
              <b>{String(ev.title || "").replace(/^AMA:\s*/, "")}</b>
              <span>
                {fmtDay(ev.start_time)} · {fmtTime(ev.start_time)}
              </span>
            </span>
          </>
        )}
      </span>
      <span className="foot">
        {live ? (
          <span className="live">
            <i className="evx-live" /> Live now
          </span>
        ) : (
          <span>
            {fmtDay(ev.start_time)} · {fmtTime(ev.start_time)}
            {going ? " · You’re going" : ""}
          </span>
        )}
        <em>View event</em>
      </span>
    </Link>
  );
}

function EventRow({ ev, index, isPast, went }) {
  const live = isEventLive(ev);
  return (
    <Link to={`/app/events/${ev.slug}`} className="evx-row" data-cta="app_events_open_event">
      <span className="thumb" style={ev.cover_image_url ? undefined : { background: THUMB_COLORS[index % THUMB_COLORS.length] }}>
        {ev.cover_image_url ? <img src={ev.cover_image_url} alt="" loading="lazy" /> : ev.event_type === "AMA" ? "🎙️" : "🎥"}
      </span>
      <span className="body">
        <span className="t" style={{ display: "block" }}>{ev.title}</span>
        <span className="w">
          {live ? (
            <>
              <i className="evx-live" /> <span style={{ color: "#DF0586" }}>Live now</span>
            </>
          ) : isPast ? (
            fmtDay(ev.start_time)
          ) : (
            `${fmtDay(ev.start_time)} · ${fmtTime(ev.start_time)}`
          )}
          {went && <span className="went">· {isPast ? "Attended" : "Going"}</span>}
        </span>
        {ev.description && <span className="d">{ev.description}</span>}
      </span>
    </Link>
  );
}

function FilterSheet({ isPast, type, attended, count, onApply, onClose }) {
  const [t, setT] = useState(type);
  const [a, setA] = useState(attended);
  const n = count(t, a);
  return (
    <Sheet onClose={onClose} label="Filter events">
      <SheetClose onClick={onClose} />
      <h2>Filter events</h2>
      <p className="evx-legend">Type</p>
      <div>
        {TYPES.map(([value, label]) => (
          <label key={value} className="evx-radio">
            <span>{label}</span>
            <input type="radio" name="evx-type" checked={t === value} onChange={() => setT(value)} />
          </label>
        ))}
      </div>
      {isPast && (
        <>
          <p className="evx-legend" style={{ marginTop: 18 }}>Activity</p>
          <label className="evx-radio">
            <span>Attended only</span>
            <input type="checkbox" checked={a} onChange={(e) => setA(e.target.checked)} />
          </label>
        </>
      )}
      <button type="button" className="evx-btn wide" style={{ marginTop: 16 }} disabled={!n} onClick={() => onApply(t, a)}>
        {n ? `Show ${n} ${n === 1 ? "event" : "events"}` : "No events to show"}
      </button>
    </Sheet>
  );
}
