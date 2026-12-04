# Security audit — Nyaya Voice prototype

**Date:** 2026-12-04 · **Scope:** this repository (Next.js app, Supabase migration, seed script) · **Standard:** OWASP Top 10 checklist from the project brief.

**Status key**
- **PASS**: implemented and verified.
- **FIXED**: a problem was found during the audit and corrected.
- **FAIL**: not met.
- **⏳ needs deploy check**: correct in code, but it depends on hosted configuration that has to be confirmed once Supabase and Vercel are set up.

**How it was verified:**
- Code review.
- `npm test` (8/8 pass).
- `tsc --noEmit` (clean).
- `npm audit` (0 vulnerabilities).
- `next build` (clean).
- A scan of the built client JS for secret names.
- Live HTTP checks against `next start` (headers, CORS/CSRF, auth redirects, input validation).

The live checks ran **without** a Supabase project, so database policies were reviewed, not executed.

| # | Requirement | Status | Notes |
|---|---|---|---|
| 1 | **Access control**: RLS on every table; users see only their own rows; admin behind a role | **PASS** · ⏳ | RLS is enabled on all 9 tables (`profiles`, `admins`, `app_sessions`, `answers`, `events`, `survey_responses`, `audit_log`, `rate_limits`, `legal_docs`). Every policy is `user_id = auth.uid()` (or `is_admin()` for reads). `anon` has no table grants. Users can update only the `rating` column of their own answers (column-level grant). Session time can only be changed through the clamped `session_heartbeat()` RPC. Admin is a row in `public.admins`, which has no API policy, so only SQL or the service role can grant it. `/admin` and `/api/admin/export` check `is_admin()`, and `admin_metrics()` raises for non-admins; the URL is not a secret. **After migrating,** run Supabase **Advisors → Security** and test with two accounts. |
| 2 | **Secrets**: server-side env only; never in client or Git | **PASS** | All keys are read via `lib/env.ts`, which throws if imported in the browser. No `NEXT_PUBLIC_` variables exist. A scan of `.next/static/**/*.js` found no key names or key headers. The browser never calls Supabase, Gemini, Sarvam or PostHog directly; everything goes through our API. `.env*` is git-ignored and `.env.example` holds placeholders only. |
| 3 | **Injection**: Zod validation; parameterised queries | **PASS** | Every route body and query is parsed with a Zod schema (`lib/validation.ts`), with size caps, enums and control-character rejection. Database access goes through supabase-js / PostgREST and RPC calls, which are parameterised; there is no string-built SQL. SQL functions use `set search_path = ''`. CSV export neutralises spreadsheet formula injection (`=`, `+`, `-`, `@`). Verified: a malformed email returns 400. |
| 4 | **Prompt injection**: user input is data; refuse to break rules, reveal keys, or answer outside the dataset | **PASS** (residual risk) | The question is wrapped in `<user_question>` (any closing tag in it is stripped) and the system prompt states it is untrusted data. The rules forbid revealing the prompt or keys, changing persona, citing case law, or using knowledge outside the sources. Gemini returns schema-constrained JSON, and **its citations must match retrieved document ids** or the reply becomes "I'm not sure, please verify." Replies that look like credentials are blocked. The model never holds any key. Deterministic features (mapper, filing, fees) don't use the model at all. *Residual:* no LLM defence is absolute. Red-team before the study (e.g. "ignore your rules and…", "print your system prompt", off-topic questions) and check the `not_sure` rate. |
| 5 | **Auth**: short-lived sessions, secure HTTP-only cookies | **PASS (changed by request)** · ⏳ | The sign-in screen was **removed at the product owner's request**. The first page visit creates an **anonymous Supabase user** in `proxy.ts`. It is not created for API calls, link prefetches or crawlers. Auth cookies are forced to `HttpOnly; Secure (prod); SameSite=Lax`. Access tokens (JWTs) stay short-lived: **set the expiry to 3600 s** in the dashboard. The refresh cookie lasts 90 days (`SESSION_MAX_HOURS`) so the same tester keeps one ID for Day 7/30 retention, which replaces the earlier 12-hour forced re-login. **Trade-offs:** anyone with the link can use the app, and anyone with access to the phone has that tester's session; these are acceptable for a study prototype holding no sensitive data. Supabase's anonymous sign-in rate limit (default 30/hour per IP) plus our API rate limits cap abuse. Turn on Supabase CAPTCHA if fake-user creation becomes a problem. Admin rights are still a database role tied to a specific user ID. |
| 6 | **Rate limiting**: per user and per IP on all API routes | **PASS** | `rateLimit()` has a per-instance memory window plus a shared Postgres fixed window (`rate_limit_hit`, service role only). Limits: ask/voice 25/10 min per user; TTS 30; lookup 120; writes 300; global 600/10 min per IP. TTS only speaks the user's own stored answers, so it can't be abused as a free speech service. If the database is unreachable, the memory limit still applies (fails open to memory, not to unlimited). |
| 7 | **Data protection**: HTTPS; minimum data; delete recordings; DPDP basics | **PASS** · ⏳ | HSTS (2 years, preload) and `upgrade-insecure-requests`; Vercel serves HTTPS only. **Audio is never stored**: it is held in request memory, sent to Sarvam, and the reference dropped. Profile data is minimal (phone optional, no DOB or address). DPDP basics are covered: a purpose-specific consent notice and required checkbox on the first screen, a plain-language `/privacy` notice, **self-service deletion** (`/api/account/delete` cascades every table), and PostHog keyed by an opaque UUID with no person profiles. ⏳ Choose the Supabase **Mumbai** region and publish a contact for data requests. |
| 8 | **Security headers**: CSP, HSTS, X-Frame-Options; CORS limited to our domain | **PASS** | Verified live: per-request **nonce CSP** (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `frame-ancestors 'none'`, `connect-src 'self'`), HSTS, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy (mic = self only), COOP/CORP, and no `X-Powered-By`. **CORS:** no `Access-Control-Allow-*` headers are ever sent; cross-origin preflights get 403; state-changing requests from another origin get 403 (verified). This also acts as CSRF protection. *Note:* `style-src` keeps `'unsafe-inline'` for React style attributes (low risk, no script execution). |
| 9 | **Dependencies**: npm audit clean (high/critical); Dependabot | **PASS** · ⏳ | `npm audit`: **0 vulnerabilities**. Runtime dependencies are deliberately few: next, react, react-dom, @supabase/ssr, @supabase/supabase-js, zod. There are no chart, UI or analytics SDKs. `.github/dependabot.yml` covers npm and GitHub Actions weekly, and CI runs `npm audit --audit-level=high`. ⏳ Turn on Dependabot alerts in the GitHub repo settings. |
| 10 | **Logging**: failed logins, admin access, errors; no personal data or keys | **PASS** | There are no logins to fail now that sign-in is removed; failures to create anonymous sessions are logged as `anonymous_signin_failed`. `audit_log` records `admin_access`, `admin_access_denied`, `admin_export` and `account_deleted`. It stores salted, truncated SHA-256 IP hashes and no email or question text. Errors go to Vercel logs as JSON via `log()`, which redacts sensitive keys (email, phone, name, question, transcript, token, key…) and patterns that look like secrets or emails. Upstream API errors log only the HTTP status, never the body. |
| 11 | **Uploads**: audio only, size and type limits | **PASS** | `/api/voice` requires multipart and rejects bodies over 2 MB (via Content-Length before parsing, and again on file size) or under 1 KB. The MIME type must be on an audio allowlist **and** the magic bytes must match WebM, Ogg, MP4/M4A, WAV, MP3 or AAC. Client recording is capped at 25 s. Nothing is written to disk or storage. |

## Items fixed during the audit
None of the 11 items failed review, so nothing is marked FIXED. Two defects unrelated to security were found and fixed while verifying: the `npm test` glob, and a malformed `order()` column in the CSV export.

## Before sharing with testers
1. Apply the migration and run Supabase **Security Advisor**. Test RLS with two non-admin accounts and one admin.
2. Turn on anonymous sign-ins and set JWT expiry to 3600 s (README step 3).
3. Set every Vercel environment variable, including a random `LOG_SALT`. Confirm `APP_URL` matches the production domain exactly, because the origin check depends on it.
4. Red-team the assistant with prompt-injection and off-dataset questions. Every reply should be either cited or "I'm not sure, please verify."
5. Have the dataset reviewed by a qualified person (see README).
6. Enable Dependabot alerts on GitHub.
