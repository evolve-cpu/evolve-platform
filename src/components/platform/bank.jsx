import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { FullPage, Sheet, SheetClose, useToast } from "./ui";
import { setDevFlag, useDevFlags } from "./devFlags";
import "./platform.css";
import "./earn.css";

/* Bank details for Earn with evolve rewards (public.bank_details, one row
   per person, see earn_bank_updates.sql). Added from Settings / the account
   menu, or from Earn itself: both open the same form, held by the platform
   shell through useBank(). */

const FIELDS = "account_name, bank_name, account_number, account_type, ifsc, pan, updated_at";
const EMPTY = { account_name: "", bank_name: "", account_number: "", account_type: "Savings", ifsc: "", pan: "" };
const SAMPLE = { account_name: "Test Designer", bank_name: "HDFC Bank", account_number: "000000001234", account_type: "Savings", ifsc: "HDFC0001234", pan: "ABCDE1234F" };

// first four letters of an IFSC → the bank, to fill its name in for them
const BANKS = {
  HDFC: "HDFC Bank", ICIC: "ICICI Bank", SBIN: "State Bank of India", UTIB: "Axis Bank", KKBK: "Kotak Mahindra Bank",
  PUNB: "Punjab National Bank", BARB: "Bank of Baroda", CNRB: "Canara Bank", IDIB: "Indian Bank", YESB: "Yes Bank",
  INDB: "IndusInd Bank", IOBA: "Indian Overseas Bank", UBIN: "Union Bank of India", FDRL: "Federal Bank",
  IDFB: "IDFC First Bank", KARB: "Karnataka Bank", BKID: "Bank of India", MAHB: "Bank of Maharashtra"
};

export const maskedAccount = (b) => `${b.bank_name} ••••${b.account_number.slice(-4)}`;

/**
 * The signed-in person's bank details plus the form.
 *   details   undefined while loading, null when there are none
 *   edit()    opens the form
 *   ui        render once in the shell (form + "saved" message)
 */
export function useBank(user, desktop = false) {
  const flag = useDevFlags().bank; // test panel: "none" | "added"
  const [real, setReal] = useState(undefined);
  const [typed, setTyped] = useState(null); // what was typed while testing, never stored
  const [open, setOpen] = useState(false);
  const [toast, showToast] = useToast();
  const details = flag ? (flag === "added" ? typed || SAMPLE : null) : real;

  useEffect(() => {
    let alive = true;
    supabase
      .from("bank_details")
      .select(FIELDS)
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error("bank details load error:", error.message);
        if (alive) setReal(data || null);
      });
    return () => {
      alive = false;
    };
  }, [user.id]);

  async function save(values) {
    if (flag) {
      setTyped(values);
      setDevFlag("bank", "added");
    } else {
      const { data, error } = await supabase
        .from("bank_details")
        .upsert({ user_id: user.id, ...values }, { onConflict: "user_id" })
        .select(FIELDS)
        .single();
      if (error) {
        console.error("bank details save error:", error.message);
        throw new Error("Couldn’t save your bank details. Try again.");
      }
      setReal(data);
    }
    setOpen(false);
    showToast("Bank details saved");
  }

  async function remove() {
    if (flag) {
      setTyped(null);
      setDevFlag("bank", "none");
    } else {
      const { error } = await supabase.from("bank_details").delete().eq("user_id", user.id);
      if (error) throw new Error("Couldn’t remove your bank details. Try again.");
      setReal(null);
    }
    setOpen(false);
    showToast("Bank details removed");
  }

  return {
    details,
    edit: () => setOpen(true),
    ui: (
      <>
        {open && details !== undefined && (
          <BankForm current={details} desktop={desktop} testMode={!!flag} onSave={save} onRemove={remove} onClose={() => setOpen(false)} />
        )}
        {toast}
      </>
    )
  };
}

/** Earn's reminder: asks for bank details, or says where rewards go. */
export function BankCard({ bank, approved }) {
  if (bank.details === undefined) return null;
  if (bank.details) {
    return (
      <div className="evx-bk-card ok">
        <p>
          Rewards go to <b>{maskedAccount(bank.details)}</b>
        </p>
        <button type="button" className="lnk" onClick={bank.edit}>
          Edit
        </button>
      </div>
    );
  }
  return (
    <div className="evx-bk-card">
      <div>
        <b>{approved ? "Your post is approved" : "Where should we send your reward?"}</b>
        <p>{approved ? "Add your bank details to receive your reward." : "Add your bank details now, so we can pay you once your post is approved."}</p>
      </div>
      <button type="button" onClick={bank.edit} data-cta="app_earn_add_bank">
        Add bank details
      </button>
    </div>
  );
}

const digits = (v) => v.replace(/\D/g, "").slice(0, 18);
const code = (n) => (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, n);

function BankForm({ current, desktop, testMode, onSave, onRemove, onClose }) {
  const start = current ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, current[k]])) : EMPTY;
  const [v, setV] = useState(start);
  const [again, setAgain] = useState(start.account_number);
  const [bankTyped, setBankTyped] = useState(!!start.bank_name);
  const [left, setLeft] = useState({}); // fields they've finished with, so errors don't show mid-typing
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const val = { ...v, account_name: v.account_name.trim(), bank_name: v.bank_name.trim() };
  const bad = {
    account_number: !/^\d{9,18}$/.test(val.account_number),
    again: again !== val.account_number,
    ifsc: !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(val.ifsc),
    pan: !/^[A-Z]{5}\d{4}[A-Z]$/.test(val.pan)
  };
  const changed = Object.keys(EMPTY).some((k) => val[k] !== start[k]);
  const ok = val.account_name.length > 1 && val.bank_name.length > 1 && !Object.values(bad).some(Boolean) && changed;

  async function run(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (key, label, { hint, message, value = v[key], onChange, ...props } = {}) => {
    const wrong = !!message && !!left[key] && !!value && bad[key];
    return (
      <div className={props.full ? "full" : undefined}>
        <label className="evx-label" htmlFor={`evx-bk-${key}`}>
          {label} {hint && <em>{hint}</em>}
        </label>
        <input
          id={`evx-bk-${key}`}
          className={`evx-input${wrong ? " bad" : ""}`}
          type="text"
          autoComplete="off"
          inputMode={props.inputMode}
          placeholder={props.placeholder}
          maxLength={props.maxLength || 120}
          value={value}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `evx-bk-${key}-e` : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setLeft((l) => ({ ...l, [key]: true }))}
        />
        {wrong && (
          <p className="evx-err" id={`evx-bk-${key}-e`} role="alert">
            {message}
          </p>
        )}
      </div>
    );
  };
  const set = (k, clean = (x) => x) => (x) => setV((s) => ({ ...s, [k]: clean(x) }));

  const form = (
    <form
      className="evx-bk"
      noValidate
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) run(() => onSave(val));
      }}
    >
      <p className="evx-bk-lead">Rewards are sent by bank transfer. Use an account in your own name.</p>
      <div className="evx-bk-grid">
        {field("account_name", "Full name", { full: true, hint: "as on your bank account", onChange: set("account_name") })}
        {field("bank_name", "Bank name", {
          full: true,
          onChange: (x) => {
            setBankTyped(!!x);
            set("bank_name")(x);
          }
        })}
        {field("account_number", "Account number", { inputMode: "numeric", maxLength: 24, message: "Account numbers have 9 to 18 digits.", onChange: set("account_number", digits) })}
        {field("again", "Confirm account number", { inputMode: "numeric", maxLength: 24, value: again, message: "Account numbers do not match.", onChange: (x) => setAgain(digits(x)) })}
        <div className="full">
          <span className="evx-label" id="evx-bk-type">
            Account type
          </span>
          <div className="evx-bk-seg" role="radiogroup" aria-labelledby="evx-bk-type">
            {["Savings", "Current"].map((t) => (
              <label key={t}>
                <input type="radio" name="evx-bk-type" checked={v.account_type === t} onChange={() => set("account_type")(t)} />
                {t}
              </label>
            ))}
          </div>
        </div>
        {field("ifsc", "IFSC code", {
          placeholder: "e.g. HDFC0001234",
          message: "Enter the 11-character IFSC code.",
          onChange: (x) => {
            const ifsc = code(11)(x);
            setV((s) => ({ ...s, ifsc, bank_name: bankTyped ? s.bank_name : BANKS[ifsc.slice(0, 4)] || "" }));
          }
        })}
        {field("pan", "PAN", { hint: "needed for tax on rewards", placeholder: "e.g. ABCDE1234F", message: "Enter a valid 10-character PAN.", onChange: set("pan", code(10)) })}
      </div>
      <p className="evx-note">We use these details only to pay your rewards.{testMode ? " Test mode: nothing is saved." : ""}</p>
      {error && (
        <p className="evx-err" role="alert">
          {error}
        </p>
      )}
      <div className="evx-bk-foot">
        <button type="submit" className="evx-btn" disabled={!ok || busy}>
          {busy ? "Saving…" : "Save bank details"}
        </button>
        {current && (
          <button type="button" className="rm" disabled={busy} onClick={() => run(onRemove)}>
            Remove bank details
          </button>
        )}
      </div>
    </form>
  );

  if (!desktop) {
    return (
      <FullPage title="Bank details" onBack={onClose}>
        {form}
      </FullPage>
    );
  }
  return (
    <Sheet onClose={busy ? undefined : onClose} label="Bank details">
      <SheetClose onClick={onClose} />
      <h2>Bank details</h2>
      {form}
    </Sheet>
  );
}
