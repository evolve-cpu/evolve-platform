import { useState } from "react";
import { TEAM_SIZES, bareDomain, companyFromEmail, createCompany, firstName, nameFromEmail, webOk } from "./lib";
import { I, Spinner } from "./ui";

/**
 * First visit after signing in: "Let’s get to know you" → "Tell us about
 * your company" (s-setup / s-company in the mockup). Saving creates the
 * company through create_company(), which also refuses personal inboxes.
 */
export default function Setup({ user, onDone, onLogout, preview = false }) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(() => (user.name && !user.name.includes("@") ? user.name : nameFromEmail(user.email)));
  const [role, setRole] = useState("");
  const [co, setCo] = useState(() => companyFromEmail(user.email));
  const [web, setWeb] = useState(() => user.email.split("@")[1] || "");
  const [size, setSize] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const step1Ok = name.trim() && role.trim();
  const step2Ok = co.trim() && web.trim() && size;
  const hey = firstName(name) || firstName(nameFromEmail(user.email));

  async function finish() {
    if (!webOk(web)) return setErr("Enter a valid website, like acmestudio.com");
    setErr("");
    setBusy(true);
    if (preview) {
      // Test flows replay: nothing is saved
      await new Promise((r) => setTimeout(r, 500));
      onDone();
      return;
    }
    try {
      await createCompany({ name: co.trim(), website: bareDomain(web), teamSize: size, fullName: name.trim(), jobTitle: role.trim() });
      await onDone();
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  }

  const dots = (
    <div className="dots" role="tablist" aria-label="Steps">
      <button type="button" className={`dot${step === 1 ? " on" : ""}`} aria-label="Step 1 of 2" onClick={() => setStep(1)} />
      <button
        type="button"
        className={`dot${step === 2 ? " on" : ""}`}
        aria-label="Step 2 of 2"
        onClick={() => step1Ok && setStep(2)}
      />
    </div>
  );

  return (
    <div className="cx cx-setup">
      <div className="col">
        <div className="su-head">
          <img className="logo" src="/images/evolve-logo.svg" alt="evolve" />
          <h1>Hey {hey} 👋</h1>
          <p className="sub">Welcome to evolve</p>
        </div>

        {step === 1 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (step1Ok) setStep(2);
            }}
            style={{ display: "contents" }}
          >
            <h2 className="su-title">Let’s get to know you</h2>
            <label className="lab" htmlFor="cx-name">Your name</label>
            <input className="inp" id="cx-name" autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            <label className="lab" htmlFor="cx-role">Your role</label>
            <input
              className="inp"
              id="cx-role"
              autoComplete="organization-title"
              placeholder="e.g. Design lead, Talent partner"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              maxLength={120}
              autoFocus
            />
            {dots}
            <div className="foot">
              <button className="btn-primary" type="submit" disabled={!step1Ok}>
                Continue
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (step2Ok && !busy) finish();
            }}
            style={{ display: "contents" }}
          >
            <h2 className="su-title">Tell us about your company</h2>
            <label className="lab" htmlFor="cx-co">What is it called?</label>
            <input className="inp" id="cx-co" autoComplete="organization" placeholder="e.g. Acme Studio" value={co} onChange={(e) => setCo(e.target.value)} maxLength={120} />
            <label className="lab" htmlFor="cx-web">Company website</label>
            <input
              className="inp"
              id="cx-web"
              type="url"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              placeholder="e.g. acmestudio.com"
              value={web}
              onChange={(e) => setWeb(e.target.value)}
              maxLength={200}
            />
            <label className="lab" htmlFor="cx-size">Team size</label>
            <div className="selwrap">
              <select className={`inp${size ? "" : " empty"}`} id="cx-size" value={size} onChange={(e) => setSize(e.target.value)}>
                <option value="" disabled>
                  Select team size
                </option>
                {TEAM_SIZES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              {I.down}
            </div>
            {dots}
            <p className="err" role="alert">{err}</p>
            <div className="foot">
              <button className="btn-primary" type="submit" disabled={!step2Ok || busy}>
                {busy ? <Spinner /> : "Continue"}
              </button>
            </div>
          </form>
        )}
        {preview ? (
          <p className="out">
            Test flow replay · nothing is saved ·{" "}
            <button type="button" onClick={onDone}>
              Exit
            </button>
          </p>
        ) : (
          <p className="out">
            Signed in as {user.email} ·{" "}
            <button type="button" onClick={onLogout}>
              Not you?
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
