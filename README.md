# Nyayam — prototype

A voice-first legal-procedure assistant for law students and junior advocates in Tamil Nadu (Madras High Court and district courts). It exists to **collect feedback from a small test group**: what they use, what they need, and what they would pay. It is a prototype, **not legal advice**.

Everything runs on free tiers: Next.js on Vercel, Supabase (auth, Postgres + pgvector), Google Gemini (embeddings + answers), Sarvam AI (speech-to-text and text-to-speech) and PostHog (product analytics).

## Voice Engine & Design

- **Hands-free conversation:** tap once and Nyayam listens, answers aloud in the language it heard, then listens again. Speaking while it talks interrupts it.
- **Listening chain:** Wispr Flow → Sarvam → Gemini → the phone's own speech recognition. Each provider is used only when its key is set, and a failure hands over to the next.
- **Voice chain:** ElevenLabs → Sarvam → the phone's own voice.
- **Backup models:** when one Gemini model is busy, the next is tried; with `GEMINI_BACKUP_API_KEY` set, a second key with its own free-tier quota is tried too.
- **Paper-like look:** cream paper, ink and lilac, the round stamp mark, EB Garamond and Figtree.

Answer speed (measured 2026-12-04 on free tiers): listening about 0.6 s with Sarvam; a typical answer 3–7 s, longer when Gemini's free tier is congested. When every model is busy, Nyayam says so in the person's language and listens again.

## What it does

| Feature | How it works |
|---|---|
| **Voice Q&A** (main screen) | A hands-free conversation. Speech goes through the listening chain with automatic language detection (Tamil, Telugu, Hindi, English and mixed speech). The question is translated to English for the search only (Sarvam `mayura:v1`, with Gemini as backup), matched against the dataset with both the translation and the original words, answered by Gemini, and spoken back in the same language. Follow-up questions use the last few turns. There is no language picker. |
| **Section mapper** | Say or type `CrPC 438`, `IPC 420` or `Evidence 65B` (or a new section such as `BNSS 482`). Old and new sections are shown side by side from the mapping table, with no model involved. |
| **What do I file next?** | Pick a case stage to see the next steps, likely registry objections and limitation deadlines, each with its source. |
| **Court fee / stamp duty** | Pick a case or document type and enter the value to get a Tamil Nadu estimate and the rule it came from. |
| **Quick / Explain** | Quick gives 1–3 sentences for the court corridor. Explain gives numbered steps and shows notes and sources. |

**Trust rules** (updated at the product owner's request: the assistant now answers any question, but always shows where the answer came from)
- **Verified:** answered from the dataset, with sources listed. A citation counts only if it points at a document that was actually retrieved.
- **General:** answered from the model's general knowledge. It carries a "General answer, not from our verified sources. Please verify." label in the user's language, and has no citations.
- **Chat:** greetings and small talk get a short reply in the user's language.
- **Not sure:** refusals, prompt-injection attempts and genuinely unknown answers reply "I'm not sure, please verify."
- `answers.answer_kind` records which kind each answer was, and the admin dashboard charts it.
- Gemini is told never to mention case law or invent sections, and its citations are checked against the documents actually retrieved.
- "Prototype, not legal advice" is pinned to the bottom of every screen.

**Study instrumentation**
- **No sign-in screen.** The first visit silently creates an anonymous Supabase user (a random UUID in an HTTP-only cookie that lasts 90 days), so every action is still tied to a user ID and retention can be measured. The first screen asks for name, optional phone, role, college/court and city, shows the consent notice, and requires the consent box to be ticked.
- Testers should use the same phone and browser throughout the study. Clearing cookies or switching browser counts as a new user.
- The app records session and feature time, listening time, replays and skips, thumbs up/down, "not sure" counts and the language detected.
- A 10-question survey is offered after the 3rd session and from the menu.
- The admin dashboard (`/admin`, admin role only) shows charts and offers CSV export.

## The seeded dataset (`data/`)

| File | Contents |
|---|---|
| `section_map.json` | 156 mappings: CrPC→BNSS (54), IPC→BNS (74), Evidence Act→BSA (28) |
| `key_sections.json` | 26 key BNSS/BNS/BSA provisions with plain-language notes |
| `limitation.json` | 32 common limitation periods (Limitation Act, CPC, BNSS, NI Act s.138, Arbitration s.34, Consumer Act, SLP) |
| `objections.json` | 17 common registry objections and how to cure them |
| `filing_stages.json` | 17 civil and criminal case stages linking next steps, objections and limitation |
| `fee_rules.json` | 29 TN court fee and stamp duty / registration fee rules |

Every entry has a `source_ref`. `npm test` fails if any entry lacks one.

> ⚠️ **Before the study, have a qualified person check the dataset against the bare Acts.**
> - **Fee figures:** checked on 2026-12-04 against the TN Court-Fees (Amendment) Act 2017 (TN Act 6 of 2017) and the TN Single Window Portal stamp-duty table (G.O.34/2023, G.O.69/2023, TN Act 13/2024).
> - **Section mappings and practice notes:** AI-assisted drafts.
> - **Registry objections:** general practice notes, not quotations from the rules.

## Setup

### 1. Accounts and keys (all free)
- **Supabase**: create a project, preferably in the **Mumbai (ap-south-1)** region to keep data in India.
- **Gemini**: create an API key at <https://aistudio.google.com/apikey>.
- **Sarvam AI**: create an API key at <https://dashboard.sarvam.ai>. Free credits are included.
- **PostHog** (optional): create a project and copy the *project API key*. Events are sent server-side only.

### 2. Database
In the Supabase SQL editor, run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql). Alternatively, run `supabase db push` with the CLI.

### 3. Supabase Auth settings
- **Authentication → Sign In / Providers → Allow anonymous sign-ins**: turn this **on**. The app has no sign-in screen and won't start without it.
- **Authentication → Rate limits → Anonymous sign-ins**: keep the default (30 per hour per IP) or lower it. This limits fake-user creation.
- **Authentication → URL configuration**: set Site URL to your Vercel URL.
- **JWT expiry**: 3600 seconds, so access tokens stay short-lived. The refresh cookie lasts `SESSION_MAX_HOURS` (default 90 days) so the same tester keeps the same ID for retention.
- No email or SMTP setup is needed.

### 4. Local run
```bash
cp .env.example .env.local      # fill in the values
npm install
npm run seed                    # embeds 277 dataset documents into legal_docs
npm run dev                     # http://localhost:3000
```

### 5. Make yourself an admin
Open the app in the browser you'll use as admin and complete the welcome form. Then open **Privacy & my data**, copy *Your anonymous user ID*, and run this in the SQL editor:
```sql
insert into public.admins (user_id) values ('<your user id>');
```
Admin rights are tied to that browser's cookie. If you clear cookies, repeat this step with the new ID.
Admin rights live in the database. `/admin` returns 404 for everyone else, and `admin_metrics()` refuses non-admins.

### 6. Deploy to Vercel
1. Push the repo to GitHub. `.env*` files are git-ignored.
2. Import the repo in Vercel (Framework: Next.js).
3. Add every variable from `.env.example` under **Settings → Environment Variables**. Set `APP_URL` to the production URL.
4. Deploy, then put the production URL into the Supabase URL configuration (step 3).
5. On GitHub, enable **Dependabot alerts** and **security updates** (`.github/dependabot.yml` is included). CI runs tests, type checks, `npm audit` and a build on every push.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Next.js |
| `npm test` | Unit tests for the section parser, fee maths and dataset integrity |
| `npm run typecheck` | TypeScript |
| `npm run seed` | Embeds and upserts the dataset (`-- --dry` validates it only) |
| `npm run audit` | `npm audit --audit-level=high` |

## Project layout
```
app/                 pages + API routes (app/api/*)
components/          client UI (VoiceHome, AnswerCard, Tracker, …)
components/ui/       shadcn/ui components (radix-nova), resized to 44px+ touch targets
lib/                 server logic: rag, gemini, sarvam, security, validation, legal (pure)
data/                the seeded legal dataset (JSON)
supabase/migrations/ schema, RLS policies, functions
scripts/seed.mjs     dataset → embeddings → Supabase
design-system/       UI tokens generated with the ui-ux-pro-max skill
proxy.ts             CSP nonce, same-origin API guard, session refresh/timeout
```

## UI and phone performance
- **UI:** shadcn/ui (Radix) with Tailwind CSS 4. Theme tokens in `app/globals.css` follow `design-system/nyaya-voice/MASTER.md`. Dark mode follows the phone's setting.
- **Built for cheap Android phones on slow networks:**
  - The menu's dropdown code loads only when the menu is tapped.
  - Pickers use the phone's native select.
  - The Quick/Explain switch uses plain buttons instead of Radix.
  - No backdrop blur, no web fonts for body text, safe-area insets respected, no tap delay.
  - An installable web-app manifest is included.
- **Page weight** (first load, gzip): about 193–206 KB of JavaScript (about 155 KB of that is React and Next.js) plus 11 KB of CSS.
- Install shadcn components by hand (`components/ui/*`). The shadcn CLI's dependency install fails under npm 12 (`EALLOWSCRIPTS`).

## How the metrics are defined
- **Session**: starts when the app opens. A new session begins after 30 minutes without activity. Time counts only while the tab is visible (heartbeat every 30 seconds).
- **Retention, day N**: of the users whose first session was at least N days ago (IST), the share who came back on day N or later.
- **Listening time**: seconds of TTS audio actually played. "Completed" means it played to the end. A skip is Stop being pressed, or a new question asked, while the answer is playing.

See [SECURITY_AUDIT.md](SECURITY_AUDIT.md) for the OWASP checklist.
