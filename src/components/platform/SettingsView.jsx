import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { useMembership, trialBannerCopy } from "../membership/MembershipProvider";
import { Avatar, Icon, PageHead, FullPage, Sheet, SheetClose } from "./ui";
import { maskedAccount } from "./bank";
import { AddFileSheet, fileLabel } from "./TalentPool";

/* Settings — the ☰ in the profile header. Personal details, files, Earn with
   evolve and the bank details its rewards go to, plan,
   invoices, help, log out / delete. */

const AREAS = ["UX/UI design", "Product design", "Graphic design", "Brand design", "Illustration", "Motion design", "Service design", "Design research", "Other"];
const YEARS_OF_STUDY = ["1st year", "2nd year", "3rd year", "4th year", "5th year", "In school"];
const YEARS = ["Less than 1", "1", "2", "3", "4", "5", "6", "7", "8+"];

export default function SettingsView({ user, setUser, pool, bank, onBack, onEarn, onInvoices, onLogOut, onDeleteAccount }) {
  const membership = useMembership();
  const [edit, setEdit] = useState(null); // name | phone | location | details | email | photo
  const [adding, setAdding] = useState(null);
  const stage = user.career_stage || "student";
  const details =
    stage === "working"
      ? [user.designation, user.company].filter(Boolean).join(" at ") || "Add work details"
      : [user.standard, user.stream || user.school_name].filter(Boolean).join(" · ") || "Add study details";
  const plan = trialBannerCopy(user, membership.access);

  async function save(patch) {
    const { data, error } = await supabase.from("profiles").update(patch).eq("id", user.id).select(Object.keys(patch).join(", ")).maybeSingle();
    if (error || !data) throw new Error(error?.message || "That didn't save. Try again.");
    setUser((u) => (u ? { ...u, ...data } : u));
  }

  const row = (key, icon, value, sub, onClick, extra = "") => (
    <button key={key} type="button" className={`evx-item ${extra}`} onClick={onClick}>
      <span className="ic">{icon}</span>
      <span className="tx">
        <b>{value}</b>
        {sub && <small>{sub}</small>}
      </span>
      {onClick && <Icon.chev className="chev" />}
    </button>
  );

  return (
    <div className="evx-settings">
      <PageHead title="Settings" onBack={onBack} />
      <div className="evx-photo">
        <button type="button" aria-label="Change photo" onClick={() => setEdit("photo")}>
          <Avatar user={user} />
          <span className="cam">
            <Icon.camera />
          </span>
        </button>
      </div>

      <p className="evx-group">Personal information</p>
      {row("name", <Icon.user />, user.name || "Add your name", null, () => setEdit("name"))}
      {row("details", <Icon.cap />, `Current status: ${stage === "working" ? "Working professional" : "Student"}`, details, () => setEdit("details"))}
      {row("email", <Icon.mail />, user.email || "No email", null, () => setEdit("email"))}
      {row("phone", <Icon.phone />, user.phone || "Add phone number", null, () => setEdit("phone"))}
      {row("location", <Icon.pin />, user.location || "Add location", null, () => setEdit("location"))}

      <p className="evx-group">My files</p>
      {row("portfolio", <Icon.portfolio />, pool.sources.portfolio ? "Portfolio" : "Add portfolio", fileLabel(pool.sources.portfolio), () => setAdding("portfolio"))}
      {row("resume", <Icon.resume />, pool.sources.resume ? "Resume" : "Add resume", fileLabel(pool.sources.resume), () => setAdding("resume"))}

      <p className="evx-group">Earn</p>
      {row("earn", <Icon.navEarn />, "Earn with evolve", user.earn_joined_at ? "Send in a post or check on one" : "Apply, post and get rewarded", onEarn)}
      {row("bank", <Icon.bank />, "Bank details", bank.details ? maskedAccount(bank.details) : "Add to receive rewards", bank.edit)}

      <p className="evx-group">General</p>
      {row("plan", <Icon.card />, "Plan and membership", plan?.text, () => membership.openTrialStatus())}
      {row("invoices", <Icon.invoice />, "Invoices", null, onInvoices)}
      {row("help", <Icon.help style={{ strokeWidth: 2 }} />, "Help and support", "content@evolvedesign.academy", () => (window.location.href = "mailto:content@evolvedesign.academy"))}

      <p className="evx-group">Account</p>
      {row("logout", <Icon.logout />, "Log out", null, onLogOut)}
      {row("delete", <Icon.trash />, "Delete account", null, onDeleteAccount, "danger")}

      {adding && <AddFileSheet kind={adding} current={pool.sources[adding]} onSave={pool.saveSource} onClose={() => setAdding(null)} />}
      {edit === "photo" && <PhotoSheet user={user} save={save} onClose={() => setEdit(null)} />}
      {edit === "email" && (
        <Sheet onClose={() => setEdit(null)} label="Email">
          <SheetClose onClick={() => setEdit(null)} />
          <h2>Email</h2>
          <p>
            You sign in with <b style={{ color: "#fff", wordBreak: "break-all" }}>{user.email}</b>. To move your account to a different email, write to us at content@evolvedesign.academy.
          </p>
          <button type="button" className="evx-btn wide" onClick={() => setEdit(null)}>
            Got it
          </button>
        </Sheet>
      )}
      {["name", "phone", "location"].includes(edit) && (
        <TextEdit
          field={edit}
          initial={user[edit] || ""}
          onBack={() => setEdit(null)}
          onSave={async (v) => {
            await save({ [edit]: v });
            setEdit(null);
          }}
        />
      )}
      {edit === "details" && (
        <DetailsEdit
          user={user}
          onBack={() => setEdit(null)}
          onSave={async (patch) => {
            await save(patch);
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}

const TEXT_FIELDS = {
  name: { title: "Name", type: "text", placeholder: "Your full name", ok: (v) => v.length > 1 },
  phone: { title: "Phone", type: "tel", placeholder: "+91 98765 43210", ok: (v) => v.replace(/\D/g, "").length >= 10 },
  location: { title: "Location", type: "text", placeholder: "City, Country", ok: (v) => v.length > 1 }
};

function TextEdit({ field, initial, onBack, onSave }) {
  const f = TEXT_FIELDS[field];
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const val = v.trim();
  return (
    <FullPage title={`${initial ? "Update" : "Add"} ${f.title.toLowerCase()}`} onBack={onBack}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(val);
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        <input className="evx-input" type={f.type} value={v} placeholder={f.placeholder} onChange={(e) => setV(e.target.value)} autoFocus aria-label={f.title} />
        <button type="submit" className="evx-btn wide" disabled={busy || !f.ok(val) || val === initial}>
          {busy ? "Saving…" : "Save"}
        </button>
        {error && <p className="evx-err" role="alert">{error}</p>}
      </form>
    </FullPage>
  );
}

function DetailsEdit({ user, onBack, onSave }) {
  const current = user.career_stage || "student";
  const [stage, setStage] = useState(current);
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const inAreas = !user.design_area || AREAS.includes(user.design_area);
  const [d, setD] = useState({
    school_name: user.school_name || "",
    stream: user.stream || "",
    standard: user.standard || "",
    designation: user.designation && user.designation !== "NA" ? user.designation : "",
    company: user.company || "",
    experience_years: user.experience_years || "",
    area: inAreas ? user.design_area || "" : "Other",
    areaOther: inAreas ? "" : user.design_area || ""
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setD((x) => ({ ...x, [k]: e.target.value }));
  const area = d.area === "Other" ? d.areaOther.trim() : d.area;

  const patch =
    stage === "working"
      ? { career_stage: "working", designation: d.designation.trim() || null, company: d.company.trim() || null, experience_years: d.experience_years || null, design_area: area || null }
      : { career_stage: "student", school_name: d.school_name.trim() || null, stream: d.stream.trim() || null, standard: d.standard || null, design_area: area || null };
  const switching = stage !== current;
  const changed = Object.keys(patch).some((k) => (patch[k] ?? null) !== (user[k] ?? null));
  const valid = (d.area !== "Other" || !!d.areaOther.trim()) && (!switching || (!!d.designation.trim() && !!d.company.trim()));

  const field = (k, label, props = {}) => (
    <>
      <label className="evx-label" htmlFor={`evx-d-${k}`}>{label}</label>
      <input id={`evx-d-${k}`} className="evx-input" value={d[k]} onChange={set(k)} {...props} />
    </>
  );
  const pick = (k, label, opts) => (
    <>
      <label className="evx-label" htmlFor={`evx-d-${k}`}>{label}</label>
      <select id={`evx-d-${k}`} className="evx-input" value={d[k]} onChange={set(k)}>
        <option value="">Select</option>
        {opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </>
  );

  return (
    <FullPage title={`Current status: ${stage === "working" ? "Working" : "Student"}`} onBack={onBack}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(patch);
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        {switching && <p className="evx-note" style={{ margin: "0 0 14px", color: "#FFD007" }}>You’re switching to working professional. Add your work details to finish.</p>}
        {stage === "student" ? (
          <>
            {field("school_name", "College or school")}
            {field("stream", "Course or stream")}
            {pick("standard", "Year of study", YEARS_OF_STUDY)}
            {pick("area", "Area of interest", AREAS)}
          </>
        ) : (
          <>
            {field("designation", "Job title")}
            {field("company", "Company or studio")}
            {pick("experience_years", "Years of experience", YEARS)}
            {pick("area", "Area of expertise", AREAS)}
          </>
        )}
        {d.area === "Other" && <input className="evx-input" style={{ marginTop: 10 }} placeholder="Tell us your area" aria-label="Other area" value={d.areaOther} onChange={set("areaOther")} />}
        <button type="submit" className="evx-btn wide" disabled={busy || !changed || !valid}>
          {busy ? "Saving…" : "Save changes"}
        </button>
        {error && <p className="evx-err" role="alert">{error}</p>}
        {current === "student" && stage === "student" && (
          <button type="button" className="evx-item" style={{ marginTop: 22, padding: 16, border: "1px dashed rgba(255,255,255,.25)", borderRadius: 14 }} onClick={() => setConfirmSwitch(true)}>
            <span className="tx">
              <b style={{ fontWeight: 700 }}>Started working?</b>
              <small>Switch to working professional</small>
            </span>
            <Icon.arrow className="chev" style={{ color: "#FFD007" }} />
          </button>
        )}
      </form>
      {confirmSwitch && (
        <Sheet onClose={() => setConfirmSwitch(false)} label="Switch to working professional">
          <h2>Switch to working professional?</h2>
          <p>You’ll add your work details next. This can’t be switched back to student for now.</p>
          <button
            type="button"
            className="evx-btn wide"
            onClick={() => {
              setStage("working");
              setConfirmSwitch(false);
            }}
          >
            Yes, switch
          </button>
          <button type="button" className="evx-ghost" onClick={() => setConfirmSwitch(false)}>
            Cancel
          </button>
        </Sheet>
      )}
    </FullPage>
  );
}

export function PhotoSheet({ user, save, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload(file) {
    if (!/^image\//.test(file.type)) return setError("Pick a JPG or PNG image.");
    if (file.size > 5 * 1024 * 1024) return setError("That photo is over 5 MB.");
    setBusy(true);
    setError("");
    try {
      const ext = file.name.split(".").pop();
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error: e } = await supabase.storage.from("portfolio-files").upload(path, file, { upsert: true });
      if (e) throw new Error(e.message);
      const url = supabase.storage.from("portfolio-files").getPublicUrl(path).data?.publicUrl;
      await save({ avatar_url: url });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <Sheet onClose={busy ? undefined : onClose} label="Profile photo">
      <SheetClose onClick={onClose} />
      <h2>Profile photo</h2>
      <div style={{ display: "flex", justifyContent: "center", margin: "12px 0 20px" }}>
        <Avatar user={user} style={{ width: 128, height: 128, fontSize: 42 }} />
      </div>
      <label className="evx-opt">
        <Icon.upload />
        <span>
          {busy ? "Uploading…" : "Upload a photo"}
          <small>JPG or PNG, up to 5 MB</small>
        </span>
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      {user.avatar_url && (
        <button
          type="button"
          className="evx-ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await save({ avatar_url: null });
              onClose();
            } catch (err) {
              setError(err.message);
              setBusy(false);
            }
          }}
        >
          Remove photo
        </button>
      )}
      {error && <p className="evx-err" role="alert">{error}</p>}
    </Sheet>
  );
}
