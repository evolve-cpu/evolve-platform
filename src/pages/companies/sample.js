// Sample data for the localhost "Test flows" panel (devFlags.js) — the
// designers, events and call times from evolve_corporate_mobile_flow.html.
// Ids start with "sample-" so nothing that touches them reaches the database.

export const isSample = (id) => String(id || "").startsWith("sample-");

const D = [
  ["Aarav M.", "Product designer", "Mumbai", ["Figma", "Prototyping", "Design systems"], "Product design", "Obsessed with tiny interactions. Built a habit tracker 400 classmates use.", "student"],
  ["Zoya K.", "Motion designer", "Delhi", ["After Effects", "Illustration", "Storytelling"], "Motion design", "Turns boring explainers into loud little films.", "working"],
  ["Kabir S.", "Product designer", "Bengaluru", ["Figma", "User research", "Prototyping"], "Product design", "Ran 30 interviews for a fintech case study, for fun.", "student"],
  ["Meera J.", "Brand designer", "Pune", ["Branding", "Typography", "Illustration"], "Brand design", "Type nerd. Redesigned the same cafe logo 11 times. The 11th stuck.", "working"],
  ["Rohan D.", "Graphic designer", "Hyderabad", ["Blender", "Motion", "Illustration"], "Graphic design", "Builds tiny 3D worlds at 2am. Renders ship faster than excuses.", "student"],
  ["Ananya P.", "Interaction designer", "Bengaluru", ["Figma", "Design systems", "Accessibility"], "UX/UI design", "Ships design systems that devs like. Accessibility first.", "working"],
  ["Ishaan T.", "Graphic designer", "Mumbai", ["Illustration", "Storytelling", "Branding"], "Illustration", "Draws weird creatures for brands that want to stand out.", "student"],
  ["Tara V.", "Design researcher", "Chennai", ["User research", "Prototyping", "Figma"], "Design research", "Asks why five times before opening Figma. Then moves fast.", "student"],
  ["Dev R.", "Brand designer", "Delhi", ["Branding", "Typography", "Motion"], "Brand design", "Makes identities with attitude. Every brand needs one weird rule.", "working"],
  ["Sneha L.", "Motion designer", "Pune", ["After Effects", "Storytelling", "Illustration"], "Motion design", "Kinetic type addict. 60fps or nothing.", "student"]
];

export const SAMPLE_TALENT = D.map(([name, designation, location, skills, design_area, headline, career_stage], i) => ({
  id: `sample-d${i}`,
  name,
  username: null,
  avatar_url: null,
  headline,
  skills,
  career_stage,
  designation,
  company: career_stage === "working" ? "Freelance" : null,
  stream: career_stage === "student" ? "Communication design" : null,
  school_name: null,
  standard: career_stage === "student" ? "3rd year" : null,
  design_area,
  location,
  published: i % 3 === 0,
  portfolio: i % 3 === 0 ? "behance.net/sample" : null,
  joined_at: null
}));

const at = (days, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const ev = (id, days, h, mins, event_type, title, speaker_name, speaker_title, description) => ({
  id: `sample-${id}`,
  slug: `sample-${id}`,
  title,
  description,
  event_type,
  speaker_name,
  speaker_title,
  speaker_bio: null,
  cover_image_url: null,
  start_time: at(days, h),
  end_time: new Date(new Date(at(days, h)).getTime() + mins * 60000).toISOString(),
  status: "published"
});

export const SAMPLE_EVENTS = [
  ev("e1", 8, 17, 60, "Webinar", "Hiring junior designers who grow fast", "evolve team", null, "How hiring teams spot potential in early portfolios, what to look for in a first design role, and how to set a new designer up in their first 90 days."),
  ev("e2", 21, 17, 60, "AMA", "AMA: Design in the AI age", "evolve team", null, "How AI tools are changing the design job, and what skills to look for in the next generation of designers."),
  ev("e3", 3, 18, 90, "Workshop", "Open studio night", "evolve community", null, "A relaxed evening where designers share work in progress and hiring teams drop in to say hi."),
  ev("e4", -12, 21, 60, "Webinar", "Service Design 101: Designing the Intangible", "Abhinav & Nandini", "Idiom Circular Services", "An introduction to service design: how to design the intangible parts of an experience, not just the screens."),
  ev("e5", -27, 21, 60, "AMA", "AMA: Designing in the Real-World", "Ankit Passi", "Deloitte Digital", "Design is messy, stakeholders give vague feedback and deadlines are strict. A candid session on how it really works."),
  ev("e6", -40, 18, 50, "Webinar", "How to price freelance design work", "Adya", "evolve mentor", "A straightforward framework for pricing freelance design work, from scoping to handling scope creep.")
];

export const SAMPLE_GOING = { "sample-e1": 96, "sample-e2": 210, "sample-e3": 64, "sample-e4": 204, "sample-e5": 128, "sample-e6": 180 };

export const SAMPLE_SLOTS = [
  { id: "sample-s1", starts_at: at(1, 11) },
  { id: "sample-s2", starts_at: at(2, 16) },
  { id: "sample-s3", starts_at: at(6, 12) }
];

export const SAMPLE_ABOUT = (name) =>
  `${name} designs and builds digital products and brands for its clients. The team is growing and looking to meet early-career designers.`;
