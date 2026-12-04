// api/notify.js
//
// One Vercel function that fronts six small form / email handlers, so they
// count as ONE serverless function instead of six (Vercel Hobby caps a project
// at 12). Each handler's code is unchanged — it lives in its own `_*.js`
// module (underscore files are not deployed as functions) and is dispatched
// here by `?action=`.
//
//   /api/notify?action=contact             → _contact.js            (was /api/contact)
//   /api/notify?action=send-org-invite     → _sendOrgInvite.js      (was /api/send-org-invite)
//   /api/notify?action=send-person-invite  → _sendPersonInvite.js   (was /api/send-person-invite)
//   /api/notify?action=send-brevo-email    → _sendBrevoEmail.js     (was /api/send-brevo-email)
//   /api/notify?action=request-program     → _requestProgram.js     (was /api/request-program)
//   /api/notify?action=waitlist-join       → _waitlistJoin.js       (was /api/waitlist-join)
//
// The old URLs still work: vercel.json rewrites each one to the matching
// action, so browser tabs opened before a deploy keep working.

import contact from "./_contact.js";
import sendOrgInvite from "./_sendOrgInvite.js";
import sendPersonInvite from "./_sendPersonInvite.js";
import sendBrevoEmail from "./_sendBrevoEmail.js";
import requestProgram from "./_requestProgram.js";
import waitlistJoin from "./_waitlistJoin.js";

const ACTIONS = {
  contact,
  "send-org-invite": sendOrgInvite,
  "send-person-invite": sendPersonInvite,
  "send-brevo-email": sendBrevoEmail,
  "request-program": requestProgram,
  "waitlist-join": waitlistJoin
};

export default async function handler(req, res) {
  const action = Array.isArray(req.query?.action)
    ? req.query.action[0]
    : req.query?.action;
  const fn = Object.prototype.hasOwnProperty.call(ACTIONS, action)
    ? ACTIONS[action]
    : null;
  if (!fn) return res.status(404).json({ error: "unknown action" });
  return fn(req, res);
}
