-- ============================================================
-- evolve challenges (/challenges, /challenges/:slug)
-- Run this in Supabase SQL Editor (or via supabase db push).
--
-- One row per challenge, managed from Admin → "challenges"
-- (src/pages/admn/ChallengesTab.jsx). Every challenge page has the same
-- structure; its words and pictures live in `content` (the keys are listed
-- in src/lib/challenges.js).
--
--   status  draft        only visible in the admin
--           coming_soon  in the Upcoming tab, no page to open yet
--           live         in the Upcoming tab, with its full page
--           past         in the Past tab, page shows winners and awards
-- ============================================================

create table if not exists public.challenges (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null,
  blurb       text not null default '',
  cover_url   text,
  starts_on   date not null,
  status      text not null default 'draft' check (status in ('draft', 'coming_soon', 'live', 'past')),
  content     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.challenges enable row level security;

drop policy if exists "challenges: public read" on public.challenges;
create policy "challenges: public read"
  on public.challenges for select
  using (status <> 'draft');
-- no insert/update/delete policy: written by the admin panel (service role)

-- pictures uploaded from the admin
insert into storage.buckets (id, name, public)
values ('challenge-images', 'challenge-images', true)
on conflict (id) do nothing;

-- ── the first four challenges (skipped if the slug already exists) ─────
insert into public.challenges (slug, title, blurb, cover_url, starts_on, status, content) values
(
  'colour-theory', 'Colour Theory',
  'Learn how colours work together, then use them to set a mood.',
  '/challenges/art-colour-theory.svg', '2027-02-01', 'live',
  $json${
    "hero_title": "Colour theory challenge",
    "hero_subtitle": "24 prompts, 1 month, win prizes over ₹50k",
    "date_label": "Feb 1–28th 2027",
    "about": "Colour is the quickest way to change how a design feels, and one of the easiest things to get wrong. This challenge helps you learn colour theory and apply it by doing.\n\nEvery prompt pairs a feeling with a colour rule. You pick the colours, make the work and tell us why it works.",
    "example_prompt": "Show happiness through complementary colours",
    "examples": [
      {"image_url": "/challenges/colour-sunflower.webp", "alt": "Photo of a sunflower with golden petals against a blue sky", "colors": "#F2A516, #7FB2F0", "text": "Golden petals against a blue sky. Orange-yellow and blue sit opposite each other on the wheel, so the flower pops.", "credit": "Aaron Burden", "credit_url": "https://unsplash.com/@aaronburden"},
      {"image_url": "/challenges/colour-raincoat.webp", "alt": "Illustration of a girl in a yellow raincoat with open arms, standing among blue umbrellas in the rain", "colors": "#F2E45A, #8EAEF0", "text": "A yellow raincoat among blue umbrellas. Yellow and blue are opposites, so she stands out in the crowd.", "credit": "solerodriguezart", "credit_url": "https://www.instagram.com/solerodriguezart"},
      {"image_url": "/challenges/colour-lettering.webp", "alt": "Hand lettering reading its your lucky day in orange, surrounded by blue stars on a peach background", "colors": "#FD4D03, #8CA5D6", "text": "Orange lettering on a field of blue stars. Orange and blue are opposites, so the words jump out.", "credit": "bee_creates", "credit_url": "https://www.instagram.com/bee_creates/"}
    ],
    "timeline": [
      {"date": "28 Jan 2027", "title": "Webinar on colour theory", "text": "Learn the basics from us before you start."},
      {"date": "1 Feb", "title": "Challenge opens", "text": "Prompts go live and you can start submitting."},
      {"date": "28 Feb", "title": "Last day to submit", "text": "Upload by 11:59 pm IST."},
      {"date": "1–7 Mar", "title": "Judging", "text": "Our judges review every submission, and the community votes too."},
      {"date": "6 Mar", "title": "Results", "text": "Winners, certificates and rewards go out."}
    ],
    "steps": [
      {"title": "Sign up on evolve", "text": "Create your free account on the evolve platform to take part."},
      {"title": "Browse the submission grid", "text": "See what everyone else is making while you work."},
      {"title": "₹10 per submission, no cap", "text": "A small fee for every artwork you upload. Submit as many times as you like for each prompt."}
    ],
    "tip": "any kind of artwork works. Illustrations, photographs, digital work or work made on paper are all welcome.",
    "ticker": "Challenge starts on 1st Feb 2027",
    "faqs": [
      {"q": "Do I need to know colour theory?", "a": "Nope. The webinar covers the basics, and the prompts teach you as you go."},
      {"q": "I'm not a designer. Can I join?", "a": "Yes. If you paint, sew, shoot, draw or design, you're in."},
      {"q": "Does it cost anything?", "a": "Signing up is free. Each submission costs ₹10."},
      {"q": "Can I submit physical work?", "a": "Yes. Scan it, or take a clear photo in daylight. We judge the file you upload."},
      {"q": "Do I have to do every prompt?", "a": "No. Do as many as you like, in any order."},
      {"q": "Can I use AI?", "a": "No generative AI and no AI palette tools. Regular apps and colour pickers are fine."},
      {"q": "What if I join late?", "a": "Everything stays open till 28 Feb. Start whenever."},
      {"q": "When are the results out?", "a": "On 6 March, after judging and community voting."}
    ],
    "closing_title": "See you on 1 Feb.",
    "closing_text": "Pick your colours and start making."
  }$json$::jsonb
),
(
  'packaging', 'Packaging',
  'Design a pack that protects what''s inside and tells its story.',
  '/challenges/art-packaging.svg', '2027-04-01', 'coming_soon', '{}'::jsonb
),
(
  'photography', 'Photography',
  'Practise framing, light and composition with whatever camera you have.',
  '/challenges/art-photography.svg', '2027-06-01', 'coming_soon', '{}'::jsonb
),
(
  'typetober', 'Typetober',
  'Our lettering challenge. One letter a day, from A to Z, all through October.',
  null, '2026-10-01', 'past',
  $json${
    "hero_title": "Typetober",
    "date_label": "1–31 October",
    "recap_about": "1 month. 26 letters. Illustrate one letter a day, A to Z, your way. No themes.",
    "sponsors": "Fontfabric, presenting partner. Rescript, stationery partner.",
    "winners_text": "26 letters, one month. These three had the strongest whole series.",
    "winners": [
      {"name": "Aryan Maurya", "note": "First place · strongest whole series", "image_1": "/challenges/typetober-aryan-a.webp", "image_2": "/challenges/typetober-aryan-b.webp", "image_3": "/challenges/typetober-aryan-c.webp", "link": "/typetober"},
      {"name": "Saumya Nandan", "note": "Second place · strongest whole series", "image_1": "/challenges/typetober-saumya-a.webp", "image_2": "/challenges/typetober-saumya-b.webp", "image_3": "/challenges/typetober-saumya-c.webp", "link": "/typetober"},
      {"name": "Malavika K.", "note": "Third place · strongest whole series", "image_1": "/challenges/typetober-malavika-a.webp", "image_2": "/challenges/typetober-malavika-b.webp", "image_3": "/challenges/typetober-malavika-c.webp", "link": "/typetober"}
    ],
    "awards": [
      {"award": "Best on Digital", "winner": "Aryan Maurya"},
      {"award": "Best on Paper", "winner": "Faria Ahmed"},
      {"award": "Wittiest Idea", "winner": "Saumya Nandan"},
      {"award": "Community Favorite", "winner": "Malavika K."},
      {"award": "Best Use of Form & Composition", "winner": "Aryan Maurya"},
      {"award": "Best Craft & Detail", "winner": "Jaydip Sanghani"},
      {"award": "Best Letter Play", "winner": "Janya V."},
      {"award": "Best Found-Object Letter", "winner": "Saumya Nandan"},
      {"award": "Best Minimal", "winner": "Malavika K."},
      {"award": "Most Consistent Series", "winner": "Jaydip Sanghani"}
    ],
    "gallery_url": "/typetober",
    "gallery_text": "Browse all the letters from Typetober on the evolve platform."
  }$json$::jsonb
)
on conflict (slug) do nothing;
