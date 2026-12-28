import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { callAdminApi } from "../../supabaseAdminClient";
import { Icon, PageHead, Sheet, SheetClose, isLink, shortUrl, withScheme } from "./ui";
import { BankCard } from "./bank";
import { MAX_MB, pickImages, uploadEarnFile } from "./earnFiles";

/* One approved post in Earn with evolve: add links to the live post and
   screenshots of its reach, any number of times. Each "Submit update" is a
   row in public.earn_updates; the clock opens the post's whole timeline. */

const MAX_ITEMS = 20; // links and screenshots per update, each
const day = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function EarnPost({ s, title, updates, bank, user, desktop, testMode, onBack, onSent, onViewSubmission }) {
  const [tab, setTab] = useState("links");
  const [url, setUrl] = useState("");
  const [badUrl, setBadUrl] = useState(false);
  const [links, setLinks] = useState([]);
  const [shots, setShots] = useState([]); // { file, url }
  const [fileError, setFileError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [timeline, setTimeline] = useState(false);

  const typed = url.trim();
  // a link typed but not added yet still counts when they submit
  const pending = typed && isLink(typed) && !links.includes(withScheme(typed)) ? [...links, withScheme(typed)] : links;
  const ready = (pending.length > 0 || shots.length > 0) && !(typed && !isLink(typed)) && pending.length <= MAX_ITEMS;

  function addLink() {
    if (!typed) return;
    if (!isLink(typed)) return setBadUrl(true);
    setLinks(pending.slice(0, MAX_ITEMS));
    setUrl("");
  }

  function addShots(files) {
    const { ok, error: e } = pickImages(files);
    setFileError(e);
    setShots((p) => [...p, ...ok.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_ITEMS));
  }

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      if (testMode) {
        onSent({ id: `test-${Date.now()}`, submission_id: s.id, links: pending, image_urls: shots.map((x) => x.url), created_at: new Date().toISOString() });
      } else {
        const image_urls = (await Promise.all(shots.map((x) => uploadEarnFile(user.id, x.file, "reach")))).filter(Boolean);
        const { data, error: e } = await supabase
          .from("earn_updates")
          .insert({ submission_id: s.id, user_id: user.id, links: pending, image_urls })
          .select("id, submission_id, links, image_urls, created_at")
          .single();
        if (e) throw new Error(e.message);
        // tells the team on Discord; not awaited, the update is already in
        callAdminApi({ op: "earn_notify", kind: "update", id: data.id }).then((r) => r.error && console.warn("earn notify:", r.error.message));
        onSent(data);
      }
      setUrl("");
      setLinks([]);
      setShots([]);
    } catch (err) {
      console.error("earn update error:", err.message);
      setError("Couldn’t send that. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const clock = (
    <button type="button" className="evx-iconbtn" aria-label="Timeline" onClick={() => setTimeline(true)}>
      <Icon.clock style={{ strokeWidth: 2 }} />
    </button>
  );

  return (
    <div className="evx-post">
      <PageHead title={title} onBack={onBack} right={clock} sub={s.decided_at ? `Approved on ${day(s.decided_at)}` : "Approved"} />
      <div className="evx-post-body">
        {s.admin_note && (
          <p className="evx-post-note">
            <b>Note from evolve</b>
            {s.admin_note}
          </p>
        )}
        {bank.details === null && <BankCard bank={bank} approved />}

        <div className={desktop ? "evd-tabs" : "evx-earn-tabs"} role="tablist">
          {[
            ["links", "Links", links.length],
            ["shots", "Analytics", shots.length]
          ].map(([k, l, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {l}
              {n ? ` (${n})` : ""}
            </button>
          ))}
        </div>

        {tab === "links" ? (
          <div role="tabpanel" aria-label="Links">
            <p className="evx-post-lead">Add the link to your live post. You can add more than one.</p>
            <div className="evx-post-row">
              <input
                className={`evx-input${badUrl ? " bad" : ""}`}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="Paste a link"
                aria-label="Link to your live post"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setBadUrl(false);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  addLink();
                }}
              />
              <button type="button" disabled={!typed || links.length >= MAX_ITEMS} onClick={addLink}>
                Add
              </button>
            </div>
            {badUrl && (
              <p className="evx-err" role="alert">
                Enter a valid link.
              </p>
            )}
            {links.map((l) => (
              <div key={l} className="evx-post-link">
                <span>{shortUrl(l)}</span>
                <button type="button" aria-label={`Remove ${shortUrl(l)}`} onClick={() => setLinks((p) => p.filter((x) => x !== l))}>
                  <Icon.close />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div role="tabpanel" aria-label="Analytics">
            <p className="evx-post-lead">Upload screenshots of your reach, views and likes. You can add more later.</p>
            <label className="evx-drop">
              <Icon.upload />
              Add screenshots
              <small>JPG or PNG, up to {MAX_MB} MB each</small>
              <input
                type="file"
                accept="image/jpeg,image/png"
                multiple
                onChange={(e) => {
                  addShots(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            {fileError && (
              <p className="evx-err" role="alert">
                {fileError}
              </p>
            )}
            {shots.length > 0 && (
              <div className="evx-thumbs">
                {shots.map((x, i) => (
                  <span key={x.url}>
                    <img src={x.url} alt={`Screenshot ${i + 1}`} />
                    <button type="button" aria-label={`Remove screenshot ${i + 1}`} onClick={() => setShots((p) => p.filter((y) => y !== x))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="evx-err" role="alert">
            {error}
          </p>
        )}
        <button type="button" className={`evx-btn send${desktop ? "" : " wide"}`} disabled={!ready || busy} onClick={submit} data-cta="app_earn_update_submit">
          {busy ? "Sending…" : "Submit update"}
        </button>
      </div>

      {timeline && (
        <Sheet onClose={() => setTimeline(false)} label="Timeline">
          <SheetClose onClick={() => setTimeline(false)} />
          <h2>Timeline</h2>
          <ol className="evx-tl">
            {updates.map((u) => (
              <li key={u.id}>
                <b>Update submitted</b>
                <small>{day(u.created_at)}</small>
                {u.links.map((l) => (
                  <a key={l} href={withScheme(l)} target="_blank" rel="noopener noreferrer">
                    {shortUrl(l)}
                  </a>
                ))}
                {u.image_urls.length > 0 && (
                  <div className="th">
                    {u.image_urls.map((x, i) => (
                      <a key={x} href={x} target="_blank" rel="noopener noreferrer">
                        <img src={x} alt={`Screenshot ${i + 1}`} />
                      </a>
                    ))}
                  </div>
                )}
              </li>
            ))}
            <li className="ok">
              <b>Approved</b>
              {s.decided_at && <small>{day(s.decided_at)}</small>}
            </li>
            <li>
              <b>Post submitted</b>
              <small>{day(s.created_at)}</small>
              <button
                type="button"
                className="evx-link"
                onClick={() => {
                  setTimeline(false);
                  onViewSubmission();
                }}
              >
                See what you sent
              </button>
            </li>
          </ol>
        </Sheet>
      )}
    </div>
  );
}
