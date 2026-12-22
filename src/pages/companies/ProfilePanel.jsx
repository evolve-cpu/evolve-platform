import { useEffect, useState } from "react";
import { useCo } from "./CompanyApp";
import { bareDomain, colorFor, deleteCompanyAccount, fmtWhen, updateCompany, updateMember, uploadImage, webOk } from "./lib";
import { callAdminApi } from "../../supabaseAdminClient";
import { I, Pic, Sheet, Spinner } from "./ui";
import { EditSheet } from "./Sheets";

function Row({ label, value, onClick, placeholder }) {
  return (
    <button type="button" className="pr" onClick={onClick} disabled={!onClick}>
      <span className="t">
        <small>{label}</small>
        <b style={value ? undefined : { color: "var(--grey)" }}>{value || placeholder}</b>
      </span>
      {onClick && I.chev}
    </button>
  );
}

export default function ProfilePanel({ open, onClose }) {
  const { user, company, member, setCompany, setMember, callAt, openCall, logout, toast } = useCo();
  const [field, setField] = useState(null);
  const [uploading, setUploading] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !field && !confirmDelete && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, field, confirmDelete, onClose]);

  const saveCo = (patch) => updateCompany(company.id, patch).then(setCompany);
  const saveMe = (patch) => updateMember(company.id, user.id, patch).then(setMember);

  const upload = (kind) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(kind);
    try {
      const url = await uploadImage(user.id, kind, file);
      if (kind === "logo") await saveCo({ logo_url: url });
      else await saveMe({ avatar_url: url });
      toast(kind === "logo" ? "Logo updated" : "Photo updated");
    } catch (ex) {
      toast(ex.message);
    }
    setUploading("");
  };

  const v = company.verification_status;
  const verText = v === "verified" ? "Verified" : v === "booked" ? `Call booked${callAt ? ` · ${fmtWhen(callAt)}` : ""}` : "Not verified · Book a call";

  async function del() {
    setDeleting(true);
    try {
      await deleteCompanyAccount(callAdminApi);
      await logout();
    } catch (ex) {
      toast(ex.message);
      setDeleting(false);
    }
  }

  return (
    <aside className={`panel-side${open ? " open" : ""}`} aria-hidden={!open} aria-label="Profile">
      <div className="pt">
        <span>Profile</span>
        <button type="button" onClick={onClose} aria-label="Close">
          {I.x}
        </button>
      </div>
      <div className="ps">
        <div className="sec-h first">Personal details</div>
        <div className="pgrp">
          <div className="pav-row">
            <div className="pav">
              {uploading === "avatar" ? <Spinner /> : <Pic src={member?.avatar_url} text={member?.full_name || user.email} />}
            </div>
            <label className="chg">
              Change photo
              <input type="file" accept="image/*" hidden onChange={upload("avatar")} />
            </label>
          </div>
          <Row
            label="Full name"
            value={member?.full_name}
            placeholder="Add your name"
            onClick={() => setField({ title: "Full name", value: member?.full_name, save: (val) => saveMe({ full_name: val }) })}
          />
          <Row
            label="Your role"
            value={member?.job_title}
            placeholder="Add your role"
            onClick={() => setField({ title: "Your role", value: member?.job_title, save: (val) => saveMe({ job_title: val }) })}
          />
          <Row label="Work email" value={user.email} />
        </div>

        <div className="sec-h">Organization details</div>
        <div className="pgrp">
          <div className="pav-row" style={{ margin: "4px 0 6px" }}>
            <div className="logo-t" style={{ width: 52, height: 52, borderRadius: 15, fontSize: 22, flexBasis: 52, ...(company.logo_url ? {} : { background: colorFor(company.id) }) }}>
              {uploading === "logo" ? <Spinner /> : <Pic src={company.logo_url} text={company.name} />}
            </div>
            <label className="chg">
              Change logo
              <input type="file" accept="image/*" hidden onChange={upload("logo")} />
            </label>
          </div>
          <Row label="Company name" value={company.name} onClick={() => setField({ title: "Company name", value: company.name, save: (val) => saveCo({ name: val }) })} />
          <Row
            label="Website"
            value={bareDomain(company.website)}
            placeholder="Add website"
            onClick={() =>
              setField({
                title: "Website",
                value: company.website,
                type: "url",
                maxLength: 200,
                validate: (val) => (webOk(val) ? "" : "Enter a valid website, like acmestudio.com"),
                save: (val) => saveCo({ website: bareDomain(val) })
              })
            }
          />
          <Row
            label="About"
            value={company.about}
            placeholder="Add a line about your company"
            onClick={() =>
              setField({ title: "About your company", value: company.about, area: true, maxLength: 600, save: (val) => saveCo({ about: val || null, about_ai: false }) })
            }
          />
          <Row
            label="Team size"
            value={company.team_size}
            placeholder="Select team size"
            onClick={() => setField({ title: "Team size", value: company.team_size, select: true, save: (val) => saveCo({ team_size: val }) })}
          />
          <Row
            label="Company verification"
            value={verText}
            onClick={v === "verified" ? () => toast("Your company is verified") : openCall}
          />
        </div>

        <div className="sec-h">Account</div>
        <div className="pgrp">
          <button type="button" className="pr" onClick={logout}>
            <span className="t">
              <b>Log out</b>
            </span>
          </button>
          <button type="button" className="pr danger" onClick={() => setConfirmDelete(true)}>
            <span className="t">
              <b>Delete account</b>
            </span>
          </button>
        </div>
      </div>

      <EditSheet field={field} onClose={() => setField(null)} />
      <Sheet open={confirmDelete} onClose={deleting ? undefined : () => setConfirmDelete(false)} labelledBy="cx-del-t">
        <h2 id="cx-del-t">Delete your account?</h2>
        <p>
          This removes your account{" "}
          {"and, if you’re the only person on it, your company’s profile, shortlist and intro requests"}. It can’t be undone.
        </p>
        <button type="button" className="btn-primary" style={{ background: "var(--error)", color: "#fff" }} onClick={del} disabled={deleting}>
          {deleting ? <Spinner /> : "Delete account"}
        </button>
        <button type="button" className="link" onClick={() => setConfirmDelete(false)} disabled={deleting}>
          Keep my account
        </button>
      </Sheet>
    </aside>
  );
}
