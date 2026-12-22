import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import { useAuth } from "../../hooks/useAuth";
import { signInWithGoogle } from "../../auth/signInLogic";
import { emailOk, isFreeEmail, nameFromEmail } from "./lib";
import { I, Spinner } from "./ui";
import "./companies.css";

const FREE_MSG = "Use your work email. Personal inboxes can’t sign up.";

/**
 * evolve for companies — sign in / sign up, at /companies.
 * This is the link shared with hiring teams (and, later, where the corporate
 * page on the website points). Google, or a 6-digit code to a work email.
 * New and returning people take the same path; /companies/app decides
 * whether they still need to set up their company.
 */
export default function CompanySignIn() {
  const { user, authLoading, logout } = useAuth();
  const [step, setStep] = useState("start"); // start | email | code
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState({ text: "", ok: false });
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);
  const codeRef = useRef(null);

  useEffect(() => {
    document.title = "evolve for companies: sign in";
  }, []);

  // Google came back with a personal account: sign it out again
  const blocked = !!user && isFreeEmail(user.email);
  useEffect(() => {
    if (!blocked) return;
    setMsg({ text: "Use your work Google account. Personal Gmail accounts can’t sign up.", ok: false });
    logout();
  }, [blocked]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (step === "email") emailRef.current?.focus();
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  if (!authLoading && user && !blocked) return <Navigate to="/companies/app" replace />;

  async function google() {
    setMsg({ text: "", ok: false });
    setStep("start");
    try {
      await signInWithGoogle("/companies");
    } catch (e) {
      setMsg({ text: e.message || "Couldn’t open Google. Try again.", ok: false });
    }
  }

  async function sendCode(e) {
    e?.preventDefault();
    const v = email.trim().toLowerCase();
    if (!emailOk(v)) return setMsg({ text: "Enter a valid work email", ok: false });
    if (isFreeEmail(v)) return setMsg({ text: FREE_MSG, ok: false });
    setBusy(true);
    setMsg({ text: "", ok: false });
    const first = nameFromEmail(v).split(" ")[0];
    const { error } = await supabase.auth.signInWithOtp({
      email: v,
      options: { shouldCreateUser: true, data: { account_type: "company", first_name: first } }
    });
    setBusy(false);
    if (error) {
      setMsg({ text: error.message || "Couldn’t send the code. Try again.", ok: false });
      return false;
    }
    setEmail(v);
    setCode("");
    setStep("code");
    return true;
  }

  async function confirm(e) {
    e?.preventDefault();
    if (code.length !== 6) return;
    setBusy(true);
    setMsg({ text: "", ok: false });
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    setBusy(false);
    if (error) return setMsg({ text: "That code didn’t work. Check it, or send a new one.", ok: false });
    // AuthContext picks up the session; the <Navigate> above takes over
  }

  return (
    <div className={`cx cx-signin${step === "code" ? " typing" : ""}`}>
      <div className="art">
        <img src="/companies/hero.webp" alt="" />
      </div>
      <section className="panel">
        <div className="in">
          {step !== "code" ? (
            <>
              <h1>Access evolve’s selected talent pool</h1>
              <p className="sub">Interns and juniors. Let’s get you started.</p>
              <button type="button" className="g" onClick={google}>
                {I.google}Continue with Google
              </button>
              <div className="or">Or continue with email</div>
              <button
                type="button"
                className="e"
                aria-expanded={step === "email"}
                onClick={() => {
                  setStep("email");
                  setMsg({ text: "", ok: false });
                }}
              >
                {I.mail}Continue with email
              </button>
              {step === "email" ? (
                <form className="form" onSubmit={sendCode} noValidate>
                  <label htmlFor="cx-em" style={{ position: "absolute", left: -9999 }}>
                    Work email
                  </label>
                  <input
                    ref={emailRef}
                    className="inp"
                    id="cx-em"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <p className={`msg${msg.ok ? " ok" : ""}`} role="alert">
                    {msg.text}
                  </p>
                  <button className="go" type="submit" disabled={busy}>
                    {busy ? <Spinner /> : "Send me a code"}
                  </button>
                </form>
              ) : (
                msg.text && (
                  <p className="msg" role="alert" style={{ marginTop: 14 }}>
                    {msg.text}
                  </p>
                )
              )}
            </>
          ) : (
            <form onSubmit={confirm} noValidate>
              <div className="otp-head">
                <button type="button" className="back" onClick={() => setStep("email")} aria-label="Back">
                  {I.back}
                </button>
              </div>
              <h1>Check your inbox</h1>
              <p className="sub">
                We sent a 6-digit code to <b style={{ color: "#fff" }}>{email}</b>. Enter it to confirm this email is yours.
              </p>
              <div className="form">
                <input
                  ref={codeRef}
                  className="inp otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="······"
                  aria-label="6-digit code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
                <p className={`msg${msg.ok ? " ok" : ""}`} role="alert">
                  {msg.text}
                </p>
                <button className="go" type="submit" disabled={busy || code.length !== 6}>
                  {busy ? <Spinner /> : "Confirm"}
                </button>
                <button
                  type="button"
                  className="link"
                  style={{ background: "none", border: 0, color: "var(--grey)", width: "100%", padding: 12, textDecoration: "underline" }}
                  onClick={async () => {
                    if (await sendCode()) setMsg({ text: "New code sent", ok: true });
                  }}
                  disabled={busy}
                >
                  Resend code
                </button>
              </div>
            </form>
          )}
          <p className="terms">
            By continuing, you agree to evolve’s <Link to="/terms">terms &amp; conditions</Link> and{" "}
            <Link to="/privacy">privacy policy</Link>.
          </p>
        </div>
      </section>
    </div>
  );
}
