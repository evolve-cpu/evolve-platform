import { useEffect, useState } from "react";
import { useCo } from "./CompanyApp";
import { INTRO_KINDS, TEAM_SIZES, bookCall, deleteRow, fmtWhen, openSlots, saveRow, sendIntro, webOk } from "./lib";
import { I, Sheet, Spinner } from "./ui";
import { setCoFlag, useCoFlags } from "./devFlags";
import { SAMPLE_SLOTS, isSample } from "./sample";

/**
 * One field: text, long text or team size.
 * field = { title, value, type?, area?, select?, hint?, maxLength?, validate?(v) → error, save(v) → Promise }
 */
export function EditSheet({ field, onClose }) {
  const { toast } = useCo();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (field) {
      setV(field.value || (field.select ? TEAM_SIZES[0] : ""));
      setErr("");
      setBusy(false);
    }
  }, [field]);
  if (!field) return null;

  async function save(e) {
    e.preventDefault();
    const val = v.trim();
    if (!val && !field.area) return setErr("This can’t be empty");
    const bad = field.validate?.(val);
    if (bad) return setErr(bad);
    setBusy(true);
    try {
      await field.save(val);
      toast("Saved");
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} labelledBy="cx-edit-t">
      <form onSubmit={save} noValidate>
        <h2 id="cx-edit-t">{field.title}</h2>
        {field.hint && <p>{field.hint}</p>}
        {field.area ? (
          <textarea className="inp" value={v} onChange={(e) => setV(e.target.value)} maxLength={field.maxLength || 600} autoFocus />
        ) : field.select ? (
          <div className="selwrap">
            <select className="inp" value={v} onChange={(e) => setV(e.target.value)}>
              {TEAM_SIZES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {I.down}
          </div>
        ) : (
          <input
            className="inp"
            type={field.type || "text"}
            value={v}
            onChange={(e) => setV(e.target.value)}
            maxLength={field.maxLength || 120}
            autoCapitalize={field.type === "url" ? "none" : undefined}
            autoFocus
          />
        )}
        <p className="err" role="alert">{err}</p>
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? <Spinner /> : "Save"}
        </button>
      </form>
    </Sheet>
  );
}

/** add / edit / delete a client or a testimonial. item = { kind: 'client'|'test', row? } */
export function ItemSheet({ item, onClose, onSaved, onDeleted }) {
  const { company, toast } = useCo();
  const [f, setF] = useState({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (item) {
      setF(item.row ? { ...item.row } : {});
      setErr("");
      setBusy(false);
    }
  }, [item]);
  if (!item) return null;
  const client = item.kind === "client";
  const table = client ? "company_clients" : "company_testimonials";
  const set = (k) => (e) => setF((o) => ({ ...o, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    let row;
    if (client) {
      row = { name: (f.name || "").trim(), website: (f.website || "").trim() || null };
      if (!row.name) return setErr("Add the client’s name");
      if (row.website && !webOk(row.website)) return setErr("Enter a valid website, like acmefoods.com");
    } else {
      row = { quote: (f.quote || "").trim(), name: (f.name || "").trim(), role: (f.role || "").trim() || null };
      if (!row.quote) return setErr("Add what they said");
      if (!row.name) return setErr("Add their name");
    }
    setBusy(true);
    try {
      const saved = await saveRow(table, item.row ? { ...row, id: item.row.id } : { ...row, company_id: company.id });
      onSaved(saved);
      toast("Saved");
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteRow(table, item.row.id);
      onDeleted(item.row.id);
      toast("Removed");
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} labelledBy="cx-item-t">
      <form onSubmit={save} noValidate>
        <h2 id="cx-item-t">
          {item.row ? "Edit" : "Add"} {client ? "client" : "testimonial"}
        </h2>
        {client ? (
          <>
            <label className="lab" htmlFor="cx-icn">Client name</label>
            <input className="inp" id="cx-icn" placeholder="e.g. Acme Foods" value={f.name || ""} onChange={set("name")} maxLength={120} autoFocus />
            <label className="lab" htmlFor="cx-icw">Website</label>
            <input className="inp" id="cx-icw" type="url" autoCapitalize="none" placeholder="e.g. acmefoods.com" value={f.website || ""} onChange={set("website")} maxLength={200} />
          </>
        ) : (
          <>
            <label className="lab" htmlFor="cx-itq">What did they say?</label>
            <textarea className="inp" id="cx-itq" maxLength={240} placeholder="Working with the team was…" value={f.quote || ""} onChange={set("quote")} autoFocus />
            <label className="lab" htmlFor="cx-itn">Their name</label>
            <input className="inp" id="cx-itn" placeholder="e.g. Neha Rao" value={f.name || ""} onChange={set("name")} maxLength={120} />
            <label className="lab" htmlFor="cx-itr">Their role and company</label>
            <input className="inp" id="cx-itr" placeholder="e.g. Head of Marketing, Acme Foods" value={f.role || ""} onChange={set("role")} maxLength={160} />
          </>
        )}
        <p className="err" role="alert">{err}</p>
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? <Spinner /> : "Save"}
        </button>
        {item.row && (
          <button type="button" className="link danger" onClick={remove} disabled={busy}>
            Delete
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** "Request an intro" → "Request sent" */
export function IntroSheet({ designer, onClose }) {
  const { company, user, addIntro, openCall } = useCo();
  const [kind, setKind] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  useEffect(() => {
    if (designer) {
      setKind("");
      setMsg("");
      setErr("");
      setBusy(false);
      setSent(null);
    }
  }, [designer]);
  if (!designer) return null;
  const verified = company.verification_status === "verified";
  const ok = kind && msg.trim().length > 9;

  async function send() {
    setBusy(true);
    setErr("");
    try {
      if (isSample(designer.id)) {
        // Test flows sample designer: stays in this browser
        await new Promise((res) => setTimeout(res, 400));
        const r = { id: `sample-r${Date.now()}`, designer_id: designer.id, kind, status: verified ? "new" : "on_hold", created_at: new Date().toISOString() };
        addIntro(r);
        setSent(r);
        setBusy(false);
        return;
      }
      const r = await sendIntro({ companyId: company.id, userId: user.id, designerId: designer.id, kind, message: msg.trim() });
      addIntro(r);
      setSent(r);
    } catch (ex) {
      setErr(ex.message);
    }
    setBusy(false);
  }

  if (sent) {
    return (
      <Sheet open onClose={onClose}>
        <span className="badge">{I.check}</span>
        <h2>Request sent</h2>
        <p>
          {sent.status === "on_hold"
            ? `We’ll review this once your company is verified, then pass it to ${designer.name}.`
            : `We’ve passed your message to ${designer.name}. If they say yes, we’ll share contact details.`}
        </p>
        <button type="button" className="btn-primary" onClick={onClose}>
          Got it
        </button>
        {sent.status === "on_hold" && company.verification_status === "none" && (
          <button
            type="button"
            className="link"
            onClick={() => {
              onClose();
              openCall();
            }}
          >
            Book a verification call now
          </button>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={onClose} labelledBy="cx-intro-t">
      <h2 id="cx-intro-t">Request an intro</h2>
      <p>
        Tell <b style={{ color: "#fff" }}>{designer.name}</b> why you’d like to connect. Evolve passes it on, and shares contact details only if they say yes.
      </p>
      <span className="lab">What’s it for?</span>
      <div className="pills">
        {INTRO_KINDS.map((k) => (
          <button key={k} type="button" className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {k}
          </button>
        ))}
      </div>
      <label className="lab" htmlFor="cx-imsg">Message</label>
      <textarea className="inp" id="cx-imsg" maxLength={300} placeholder="Hi! We loved your work on…" value={msg} onChange={(e) => setMsg(e.target.value)} />
      {!verified && (
        <div className="status" style={{ margin: "0 0 14px" }}>
          {I.info}
          <div>
            <small>
              {company.verification_status === "booked"
                ? "Your verification call is booked. We’ll pass this on once you’re verified."
                : "Your company isn’t verified yet. We’ll review this request once you are."}
            </small>
            {company.verification_status === "none" && (
              <button
                type="button"
                className="chg"
                style={{ padding: "4px 0 0" }}
                onClick={() => {
                  onClose();
                  openCall();
                }}
              >
                Verify company
              </button>
            )}
          </div>
        </div>
      )}
      <p className="err" role="alert">{err}</p>
      <button type="button" className="btn-primary" disabled={!ok || busy} onClick={send}>
        {busy ? <Spinner /> : "Send request"}
      </button>
    </Sheet>
  );
}

/** "Get your company verified": pick one of the admin team's open slots */
export function CallSheet({ open, onClose }) {
  const { company, setCompany, toast } = useCo();
  const flags = useCoFlags();
  const [slots, setSlots] = useState(null);
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPick("");
    setErr("");
    setSlots(null);
    if (flags.slots) {
      setSlots(flags.slots === "sample" ? SAMPLE_SLOTS : []);
      return;
    }
    openSlots().then(setSlots).catch((e) => {
      setSlots([]);
      setErr(e.message);
    });
  }, [open, flags.slots]);

  async function book() {
    setBusy(true);
    setErr("");
    if (isSample(pick)) {
      // Test flows sample time: shows as booked, nothing saved
      setCoFlag("ver", "booked");
      toast("Call booked");
      setBusy(false);
      onClose();
      return;
    }
    try {
      await bookCall(pick);
      setCompany({ ...company, verification_status: "booked", verification_slot_id: pick });
      toast("Call booked");
      onClose();
    } catch (ex) {
      setErr(ex.message);
      openSlots().then(setSlots).catch(() => {});
    }
    setBusy(false);
  }

  return (
    <Sheet open={open} onClose={onClose} labelledBy="cx-call-t">
      <h2 id="cx-call-t">{company.verification_status === "booked" ? "Change your call" : "Get your company verified"}</h2>
      <p>A quick call so we know who’s hiring. Verified companies can send intro requests straight away.</p>
      {slots === null ? (
        <div style={{ padding: "18px 0", textAlign: "center", color: "var(--grey)" }}>
          <Spinner />
        </div>
      ) : slots.length ? (
        <div className="slots">
          {slots.map((s) => (
            <button key={s.id} type="button" aria-pressed={pick === s.id} onClick={() => setPick(s.id)}>
              {fmtWhen(s.starts_at)}
            </button>
          ))}
        </div>
      ) : (
        <div className="status" style={{ marginBottom: 14 }}>
          {I.clock}
          <div>
            <b>No open times right now</b>
            <small>New times are added every week. Check back soon, or write to us at content@evolvedesign.academy.</small>
          </div>
        </div>
      )}
      <p className="err" role="alert">{err}</p>
      <button type="button" className="btn-primary" disabled={!pick || busy} onClick={book}>
        {busy ? <Spinner /> : "Book call"}
      </button>
    </Sheet>
  );
}
