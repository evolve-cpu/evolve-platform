import { useNavigate } from "react-router-dom";
import { useCo } from "./CompanyApp";
import { useEventsData } from "./Events";
import { COLORS, DISCORD_URL, fmtTime } from "./lib";
import { isEventOver } from "../../lib/events";
import { I, Spinner } from "./ui";

const TZ = "Asia/Kolkata";
const monthKey = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });

export default function Community() {
  const { user, avatar } = useCo();
  const navigate = useNavigate();
  const { events } = useEventsData(user.id);

  // this month's sessions that haven't ended; if the month is done, the next few
  const upcoming = (events || []).filter((e) => !isEventOver(e)).sort((a, b) => new Date(a.start_time) - new Date(b.start_time));
  const thisMonth = upcoming.filter((e) => monthKey(e.start_time) === monthKey(Date.now()));
  const rows = thisMonth.length ? thisMonth : upcoming.slice(0, 4);

  return (
    <div>
      <div className="tb">
        <h2>Community</h2>
        {avatar}
      </div>
      <p className="subt">What’s happening this month.</p>
      <div className="discord">
        <span className="ic">{I.discord}</span>
        <div>
          <b>evolve Discord</b>
          <small>Meet designers and other hiring teams</small>
        </div>
        <a href={DISCORD_URL} target="_blank" rel="noreferrer">
          Join
        </a>
      </div>
      <h4 style={{ marginBottom: 4 }}>{thisMonth.length || !rows.length ? "This month" : "Coming up"}</h4>
      {!events ? (
        <div className="empty">
          <Spinner />
        </div>
      ) : rows.length ? (
        rows.map((e, i) => {
          const d = new Date(e.start_time);
          return (
            <button key={e.id} type="button" className="cal" onClick={() => navigate(`/companies/app/events/${e.id}`)}>
              <div className="d" style={{ background: COLORS[i % COLORS.length] }}>
                <b>{d.toLocaleDateString("en-US", { timeZone: TZ, day: "numeric" })}</b>
                <span>{d.toLocaleDateString("en-US", { timeZone: TZ, month: "short" })}</span>
              </div>
              <div>
                <strong>{e.title}</strong>
                <small>
                  {e.event_type === "Panel Discussion" ? "Panel" : e.event_type || "Event"} · {fmtTime(e.start_time)}
                </small>
              </div>
            </button>
          );
        })
      ) : (
        <div className="empty">
          <h3>Quiet month so far</h3>
          <p>New sessions are added all the time. Say hi on Discord meanwhile.</p>
        </div>
      )}
    </div>
  );
}
