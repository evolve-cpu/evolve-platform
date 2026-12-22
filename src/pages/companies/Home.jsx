import { useEffect, useRef, useState } from "react";
import { useCo } from "./CompanyApp";
import { bareDomain, colorFor, draftAbout, fmtWhen, initial, listRows, updateCompany, withScheme } from "./lib";
import { I, Pic } from "./ui";
import { EditSheet, ItemSheet } from "./Sheets";
import { useCoFlags } from "./devFlags";
import { SAMPLE_ABOUT } from "./sample";

export default function Home() {
  const { company, setCompany, avatar, callAt, openCall, openMenu } = useCo();
  const [tab, setTab] = useState("clients");
  const [clients, setClients] = useState(null);
  const [tests, setTests] = useState(null);
  const [item, setItem] = useState(null);
  const [field, setField] = useState(null);
  const [drafting, setDrafting] = useState(false);
  const tried = useRef(false);

  useEffect(() => {
    listRows("company_clients", company.id).then(setClients).catch(() => setClients([]));
    listRows("company_testimonials", company.id).then(setTests).catch(() => setTests([]));
  }, [company.id]);

  // the first time, draft "About" from the website (company-about edge fn).
  // Tried once per company per browser, so a failure doesn't loop.
  useEffect(() => {
    const key = `cx_about_tried_${company.id}`;
    if (tried.current || company.about || !company.website || localStorage.getItem(key)) return;
    tried.current = true;
    localStorage.setItem(key, "1");
    setDrafting(true);
    draftAbout()
      .then(async (about) => {
        if (about) setCompany(await updateCompany(company.id, { about, about_ai: true }));
      })
      .catch((e) => console.warn("company-about:", e.message))
      .finally(() => setDrafting(false));
  }, [company.id, company.about, company.website]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (patch) => updateCompany(company.id, patch).then(setCompany);
  // Test flows → About card
  const flags = useCoFlags();
  const showDrafting = flags.about === "drafting" || (!flags.about && drafting);
  const about = flags.about === "ai" ? SAMPLE_ABOUT(company.name) : flags.about === "empty" ? "" : company.about;
  const aboutAi = flags.about === "ai" || (!flags.about && company.about_ai);
  const domain = bareDomain(company.website);
  const v = company.verification_status;

  return (
    <div>
      <div className="tb">{avatar}</div>
      <div className="co-top">
        <div className="logo-t big" style={company.logo_url ? undefined : { background: colorFor(company.id) }}>
          <Pic src={company.logo_url} text={company.name} />
        </div>
        <h2>{company.name}</h2>
        {domain && (
          <p>
            <a href={withScheme(company.website)} target="_blank" rel="noreferrer">
              {domain}
            </a>
          </p>
        )}
        <button
          type="button"
          className={`verify-pill ${v === "verified" ? "yes" : v === "booked" ? "booked" : "no"}`}
          onClick={v === "verified" ? openMenu : openCall}
        >
          {v === "verified" ? I.shield : v === "booked" ? I.clock : I.info}
          {v === "verified" ? "Verified company" : v === "booked" ? `Call booked${callAt ? ` · ${fmtWhen(callAt)}` : ""}` : "Get verified"}
        </button>
      </div>

      <section className="block">
        <h4>About</h4>
        <div className="acard">
          <button
            type="button"
            className="ab"
            aria-label="Edit about"
            onClick={() =>
              !showDrafting &&
              setField({
                title: "About your company",
                value: company.about || "",
                area: true,
                maxLength: 600,
                save: (val) => save({ about: val || null, about_ai: false })
              })
            }
          >
            {showDrafting ? (
              <>
                <div className="sk" style={{ width: "100%" }} />
                <div className="sk" style={{ width: "92%" }} />
                <div className="sk" style={{ width: "60%", marginBottom: 0 }} />
              </>
            ) : about ? (
              <>
                <p>{about}</p>
                {aboutAi && (
                  <span className="cap">
                    {I.spark}Drafted from your website. Tap to edit.
                  </span>
                )}
              </>
            ) : (
              <p className="ph">Add a line about your company so designers know who’s reaching out.</p>
            )}
          </button>
          <button
            type="button"
            className="ab sz"
            aria-label="Edit team size"
            onClick={() => setField({ title: "Team size", value: company.team_size, select: true, save: (val) => save({ team_size: val }) })}
          >
            <span>Team size</span>
            <b>{company.team_size || "Select team size"}</b>
            {I.chev}
          </button>
        </div>
      </section>

      <div className="seg home" role="tablist">
        {[
          ["clients", "Clients"],
          ["tests", "Testimonials"]
        ].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === "clients" ? (
        <div>
          {clients?.length > 0 && (
            <div className="card">
              {clients.map((c) => (
                <button key={c.id} type="button" className="cl" onClick={() => setItem({ kind: "client", row: c })}>
                  <span className="lg" style={{ background: colorFor(c.id) }}>
                    {initial(c.name)}
                  </span>
                  <span className="t">
                    <b>{c.name}</b>
                    {c.website && <small>{bareDomain(c.website)}</small>}
                  </span>
                  {I.chev}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="addb" onClick={() => setItem({ kind: "client" })}>
            {clients?.length ? "+ Add another client" : "+ Add client"}
          </button>
        </div>
      ) : (
        <div>
          {tests?.map((t) => (
            <button key={t.id} type="button" className="te" onClick={() => setItem({ kind: "test", row: t })}>
              <p>{t.quote}</p>
              <b>{t.name}</b>
              {t.role && <small>{t.role}</small>}
            </button>
          ))}
          <button type="button" className="addb" onClick={() => setItem({ kind: "test" })}>
            {tests?.length ? "+ Add another testimonial" : "+ Add testimonial"}
          </button>
        </div>
      )}

      <ItemSheet
        item={item}
        onClose={() => setItem(null)}
        onSaved={(row) => {
          const set = item?.kind === "client" ? setClients : setTests;
          set((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row]));
        }}
        onDeleted={(id) => (item?.kind === "client" ? setClients : setTests)((l) => l.filter((x) => x.id !== id))}
      />
      <EditSheet field={field} onClose={() => setField(null)} />
    </div>
  );
}
