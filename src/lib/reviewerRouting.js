// Every Portfolio Review booking goes through one shared Calendly link.
// Ops hands each booking to the reviewer that getReviewerForStream picks
// (the same table below), so the "Your reviewer" card on the
// booking-confirmed screen matches the mentor who actually joins.
//
// `stream` isn't a closed enum: chips suggest DISCIPLINE_VALUES (see
// src/pages/Onboarding/questions.js) but learners can type anything
// ("B.Des Interaction Design", "Spatial Design", ...), so routing matches
// keywords rather than an exact list.
const CALENDLY_URL = "https://calendly.com/evolvedesignacademy/portfolioreview";

// `stream` is kept so callers don't change if per-stream links come back.
// eslint-disable-next-line no-unused-vars
export function getCalendlyUrlForStream(stream) {
  return CALENDLY_URL;
}

// The shared reviewer roster shown on the Portfolio Review marketing page's
// "the panel" section, and the source for "who's my reviewer" on the
// booking-confirmed screen, so the two never list different people.
export const REVIEWERS = [
  {
    name: "Yagnesh Ahir",
    years: "18",
    role: "Founder & Design Director, Paperclip Design · Design Coach, byStadium",
    image:
      "https://res.cloudinary.com/diuswhkzn/image/upload/v1785740530/Yagnesh_Ahir_Profile_2025_2_ckdmsn.png"
  },
  {
    name: "Sakshi Patki",
    years: "3",
    role: "Senior Creative Graphic Designer, Paperclip Design · Visual Lead, evolve",
    image:
      "https://res.cloudinary.com/diuswhkzn/image/upload/v1785832940/Frame_1801288229_ryj65z.png"
  },
  {
    name: "Sonam Gandhi",
    years: "5",
    role: "Product Designer, Paperclip Design · Mentor, evolve",
    image:
      "https://res.cloudinary.com/diuswhkzn/image/upload/v1785740530/Group_1801288230_xsbbar.png"
  },
  {
    name: "Paramdeep Singh Dayani",
    years: "8",
    role: "Architect & Production Designer · Founder, Antispace.in",
    image:
      "https://res.cloudinary.com/diuswhkzn/image/upload/v1785740530/param_1_bgprl1.png"
  },
  {
    name: "Anuj Sharma",
    years: "25",
    role: "Fashion Designer · Founder, Button Masala",
    image:
      "https://res.cloudinary.com/diuswhkzn/image/upload/v1785833013/Frame_1801288246_iykxnq.png"
  }
];

// Stream keyword -> reviewer. Rules are checked top to bottom and the first
// match wins, so a stream like "UI/UX & Product" goes to Sonam, not Yagnesh.
// Anything unmatched (product, industrial, ceramic, blank, ...) goes to
// DEFAULT_REVIEWER. Keep this in sync with the table ops uses.
const STREAM_REVIEWER_RULES = [
  {
    reviewer: "Paramdeep Singh Dayani",
    keywords: ["architecture", "space design", "spatial", "moving images", "interior"]
  },
  {
    reviewer: "Sakshi Patki",
    keywords: [
      "visual",
      "graphic",
      "communication",
      "branding",
      "illustration",
      "photography",
      "film",
      "animation"
    ]
  },
  {
    reviewer: "Sonam Gandhi",
    keywords: ["ux", "ui", "interaction", "user experience", "user interface"]
  },
  {
    reviewer: "Anuj Sharma",
    keywords: ["fashion", "textile", "apparel", "accessor"]
  }
];
const DEFAULT_REVIEWER = "Yagnesh Ahir";

function matchesKeyword(text, kw) {
  // Short tokens like "ux"/"ui" must be whole words so "cuisine" or
  // "build" don't route to Sonam.
  if (kw.length <= 3) return new RegExp(`\\b${kw}\\b`).test(text);
  return text.includes(kw);
}

function findReviewer(name) {
  return REVIEWERS.find((r) => r.name === name);
}

// `seed` is no longer used (assignment is purely by stream) but kept so
// existing callers don't break.
// eslint-disable-next-line no-unused-vars
export function getReviewerForStream(stream, seed) {
  const text = (stream || "").trim().toLowerCase();
  if (text) {
    const rule = STREAM_REVIEWER_RULES.find((r) =>
      r.keywords.some((kw) => matchesKeyword(text, kw))
    );
    if (rule) return findReviewer(rule.reviewer);
  }
  return findReviewer(DEFAULT_REVIEWER);
}

export { CALENDLY_URL };
