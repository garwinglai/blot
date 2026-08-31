# Onboarding first, signup last

Implementation plan. Written 2026-08-30. Revised after round 1 — **no LLM in the
onboarding conversation**, and the 7-day trial is deferred.

---

## 1. What this changes

Today: `Sign up` → `/signup` (account) → `(platform)/onboarding` (website → survey ×3 →
brand review → paywall) → `/home`.

After: `Sign up` → `/onboarding` **as a stranger** → email + website → Blot reads their
brand and their landing page while a scripted conversation walks them through the survey
and the integrations → the finished audit is on screen with its recommendations blurred →
confirm industry → `/signup` → the audit and brand kit follow them into the account.

The account is created after Blot has already done a piece of work for them. That is the
whole bet.

---

## 2. Decisions taken

| Question | Call | When |
|---|---|---|
| Meta/Shopify OAuth pre-signup | **Gate signup at Connect.** No ad-account tokens on an anonymous row. | round 1 |
| Persistence across signup | **One new `onboarding_leads` table**, claimed at signup. | round 1 |
| Onboarding conversation | ~~gemini-3.1-flash-lite~~ → **fully scripted. No LLM, no text input.** | round 2 |
| 7-day free trial | **Deferred.** Built after this onboarding ships. | round 2 |

---

## 3. The conversation is a script, not an agent

**There is no chat box on the public page.** The right column looks and behaves like the
chat the user already knows — Blot's messages arrive one at a time with a typing beat, the
transcript scrolls, cards appear inline — but the visitor cannot type. Every response they
give is a tap on a card.

This is the right call and it is worth writing down why, because the temptation to add the
box back will come:

- A free-text box on an **unauthenticated** page is a model endpoint anyone can point a
  script at. Prompt injection, jailbreaks into the unrelated parts of Blot's behaviour, and
  an uncapped per-request cost, all before we know a single thing about who is asking.
- Everything the conversation actually needs to do — confirm the site, ask three survey
  questions, offer two integrations, report progress, hand off to signup — is a **closed
  set of choices**. A model was never doing that work; the reducer was. The model was only
  there for a tail we can write out by hand.
- Scripted is *faster*. Every message and card appears instantly, with a deliberate typing
  beat rather than a real wait. The original brief asked for the experience to feel fast
  and curated; this is how it gets there.

### The one thing we lose, and how it comes back

The brief wanted a visitor who wonders *"what can Blot even do?"* to get an answer. That
survives as a **curated question card**: while the analysis is still running, Blot offers
four questions as taps.

```
Anything you want to know while I finish?

  › What can Blot actually do?
  › Do I need to connect Meta to try it?
  › What does it cost?
  › How do you decide what to recommend?
```

Each answer is a written paragraph that appears as a Blot message, and the card comes back
with the asked question removed. Same felt experience, every word reviewed by us, zero
model calls. Copy lives in one file — `src/content/onboardingScript.js` — the way
`content/signup.js` holds everything the signup page claims.

### Where LLMs *are* still used, and why that is different

The analysis pipeline behind the left panel still calls models: the brand read, the visual
profile, the industry classification, the page audit. That is not the thing you flagged.

> **No text a visitor typed ever reaches a model.** The only untrusted input in the whole
> flow is a URL, and it goes to Firecrawl behind `isBlockedUrl`, not to a prompt.

That line is the invariant. It goes in the route header so the next person to touch this
knows what they would be breaking.

---

## 4. Two things in the original brief I still need to flag

### 4.1 Blot cannot measure their conversion rate

Your step-1 copy was *"Blot looks for things like page speed, conversion rate, etc."*
Blot measures speed (Google's own Lighthouse number, via `readSpeed`) and **judges**
conversion design — it has no access to their analytics, so it cannot report a conversion
rate. Promising one and then not showing one is the first thing an owner-operator notices.

**Taking this call unless you say otherwise:** *"Blot reads your site the way a strategist
would: how fast it loads, what it asks people to do, and where that breaks down."* Speed is
a number; the rest is judgment, and we say so.

### 4.2 What is actually behind the blur

The findings **are** the recommendations. If everything is blurred there is nothing to
judge us on, and the wall reads as bait.

| Visible before signup | Behind the wall |
|---|---|
| `verdict`, `page_type` ("Blot read this as a free-trial signup") | The `findings` cards — `action`, `issue`, `fix` |
| Google's speed number + the third-party scripts we found | Per-finding screenshots and scroll-to-section |
| `working` — what the page already does right | |
| Counts: "4 important, 1 critical" | |

They get a real read and a real number. They pay with an email address for the fixes.
**Taking this call unless you say otherwise.**

### 4.3 Trial copy in the meantime

The trial is deferred, so until it exists the signup page cannot claim it. `content/signup.js`
gets *"Start free. No card required."* — true today, and one line to change on the day the
trial ships.

---

## 5. The flow, precisely

The lead row carries a `stage`. Everything is resumable from it.

```
enter                  step 1: email + website          (centered card, a form)
  │                    ↓ POST /api/onboarding/lead      → sets blot_lead cookie
identify               fast single-page scrape (~4s)
  │                    ↓ card: logo + name + one sentence
  │                    "Is this your website?"  ── No ──→ URL field inside the card
  │                          │ Yes
analyzing              2-col shell animates in
  │                    left:  checklist runs (NDJSON, live checkmarks)
  │                    right: "Great. While I read your site, a few questions."
survey                 card wizard — 3 questions, one at a time
  │                      1. Who runs your ads today?
  │                      2. Monthly ad spend?
  │                      3. How did you find Blot?     ← moved LAST, as asked
integrations           card: Meta row + Shopify row, Connect each
  │                    Connect → industry modal → /signup → back here, signed in,
  │                              OAuth runs for real, "I see 3 paused campaigns"
  │                    Skip    → "No problem. You'll need these before anything
  │                              goes live, and you can connect them any time."
waiting                if the left panel is still running:
  │                    "Still reading your page. Anything you want to know?"
  │                    + the four-question card (§3). Each tap prints a written answer.
done                   left panel flips to 2 tabs (Brand kit | Page analysis)
  │                    "Your brand audit and page analysis are ready.
  │                     To see the recommendations, finish signing up. [button]"
gate                   industry confirm modal  →  /signup
claimed                account exists, everything is theirs, → /home welcome
```

Every message above is emitted by a pure reducer and appears immediately.

---

## 6. Architecture

### 6.1 Routes and layout

> **⚠️ CHANGED DURING PHASE 1 — the public flow lives at `/start`, not `/onboarding`.**
>
> The approved plan moved `/onboarding` out of `(platform)` and made one route serve both
> a signed-out stranger and a signed-in user mid-flow. Two routes is better and it was
> free:
>
> - **`/start`** — public, pre-signup. Email, website, the read, the conversation, the wall.
> - **`/onboarding`** — unchanged, still authenticated, now only the post-signup remainder
>   (name → Shopify products → paywall).
>
> `OnboardingGuard` keeps redirecting incomplete users to `/onboarding` and it keeps
> meaning exactly what it meant. Nothing has to serve two auth states, `guardedRoutes.js`
> is untouched, and — the reason that matters — **Phases 1 to 3 cannot break the live
> signup path, because they add a route nobody is sent to yet.**

- `src/middleware.js` — `/start` added to `publicRoutes`. It is deliberately **not** in the
  `pathname === "/" || pathname === "/signup"` signed-in bounce: someone who creates an
  account midway through (to connect Meta) comes straight back here to finish.
- `src/app/start/page.jsx` — force-dark script + `<LeadFlow />`, same shape as `/signup`.
  No layout file needed; the root layout's `<main className="h-screen">` is enough.
- `src/hooks/auth/useAuthGate.js` — `openSignup` pushes `/start` instead of `/signup`.
  **Phase 4 only.** One line, one-line revert, and it is the rollback lever for the whole
  project. `/blog/layout.jsx` carries its own copy of the split and needs the same edit.
- `/signup` stays exactly where it is. It is now the *last* step, not the first.

### 6.2 The table

`supabase/migrations/20260830_create_onboarding_leads.sql` — written by me, applied
manually by you as usual.

```sql
CREATE TABLE public.onboarding_leads (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token        TEXT NOT NULL UNIQUE,        -- httpOnly cookie value, 32 bytes
  email        TEXT,                        -- the lead. NOT an account.
  website_url  TEXT,
  stage        TEXT NOT NULL DEFAULT 'identify',
  identity     JSONB,   -- {name, one_liner, logo_url, favicon}
  brand        JSONB,   -- analyzeBrandFromContent + visual profile + industry
  audit        JSONB,   -- the auditLandingPage result, verbatim
  survey       JSONB,   -- {adsManagedBy, monthlyAdBudget, acquisitionSource, ...}
  transcript   JSONB NOT NULL DEFAULT '[]'::jsonb,   -- so a reload resumes
  industry     TEXT,    -- confirmed at the gate
  claimed_by   UUID,    -- no FK, same reasoning as survey_responses
  claimed_at   TIMESTAMPTZ,
  ip_hash      TEXT,    -- rate limiting, not identity
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

`transcript` holds **event ids, not prose** — `[{t:"survey_answer", q:"adsManagedBy", v:"agency"}]`.
The words are replayed from `onboardingScript.js` at render time, so fixing a typo in Blot's
copy fixes it for everyone mid-flow instead of leaving stale sentences frozen in a thousand rows.

RLS **on with zero policies**, `REVOKE ALL FROM anon, authenticated` — same shape as
`survey_responses`. Every read and write goes through a server route holding the token
cookie and using the secret key. The browser never touches this table directly.

Retention: rows unclaimed for 30 days are deleted (pruned on write, no cron — the same
tradeoff `landing_page_audits` already makes).

### 6.3 The anonymous analysis

Two halves, run in parallel, streamed as NDJSON so the left panel ticks live. The route
also writes each milestone to the lead row, so a refresh recovers instead of restarting.

`POST /api/onboarding/analyze` (public, token-gated, `maxDuration = 300`):

| Step | Reuses | New |
|---|---|---|
| Identify | `scrapeWithScreenshot` (1 page) | one-sentence summary, model call on scraped text |
| Brand | `smartCrawlBrand` → `analyzeBrandFromContent` → `analyzeVisualProfile` → `classifyIndustry` | nothing |
| Page | `auditLandingPage({url, business, product: null})` | nothing |

All four brand functions are already pure — they take a URL or crawl data and return an
object. **Nothing about them needs a user.** What needs a user is the *persistence* half of
`/api/brand-kit/import` (`business_profiles`, `branding`, `assets`, storage), and that half
is skipped: the result goes to `onboarding_leads.brand` as JSON and is replayed at claim.

Two things the anonymous path must not do:
- **No `runWithUsageMeter`.** There is no account to bill. Cost is a marketing spend, capped in §6.7.
- **No `persistPageShots`.** The `page-shots` bucket's RLS is keyed by user folder. Before
  signup the panel renders from Firecrawl's own screenshot URLs, which live for days —
  far longer than the session. Shots are persisted properly at claim.

### 6.4 The scripted conversation

No API route. No model. The whole thing is a pure reducer plus a copy file.

```
src/lib/onboarding/leadScript.js     (stage, event) → {stage, messages[], card}
src/content/onboardingScript.js      every word Blot says on the public page
```

`leadScript.js` is plain JS, no React, no fetch — so it is exhaustively unit-testable, and
it is the one file to read when someone asks *"what does Blot say when they skip Shopify?"*.
Side effects (start the analysis, open the industry modal, begin OAuth) are returned as
**intents** the component performs, never done inside the reducer.

Presentation sells the mimicry: a typing indicator for a beat proportional to message
length, messages revealed one at a time, the transcript auto-scrolling. Reusing
`ThinkingIndicator` and the `ChatMessage` bubble styling so it is visually the same product
the user meets after signup — the composer is simply absent.

**The transcript is append-only and the cards are single-use.** Once a card is answered it
collapses to a compact record of the answer ("Who runs your ads: an agency"), so scrolling
back reads as a conversation that happened rather than a form that can be re-submitted.

### 6.5 The left panel

Two tabs, in a column that animates in from the step-1 card.

**Tab 1 — Brand kit.** `BusinessTab`, `VoiceTab` and `AvatarTab` all take a **duck-typed
`brandKit` prop** and are otherwise pure. A `useLeadBrandKit()` hook exposing the same shape
(`business`, `colors`, `updateBusiness`, `saveStatus`) but pointed at `/api/onboarding/lead`
reuses all three verbatim — and lets the visitor **correct** Blot's read before they even
have an account, corrections that carry into the account at claim. Two fields inside
`BusinessTab` (`ServiceAreaField`, `AdRegionField`) fetch on their own hooks and get hidden
behind the existing `essentialsOnly`-style flag.

`AudienceTab` is excluded (it needs Meta), which matches your "business, voice, avatar".

New: `LeadSectionRail` — the vertical file rail on the left, section names, click to scroll,
scroll-spy for the active one. ~60 lines.

**Tab 2 — Page analysis.** `AuditReport` and `FindingCard` render from an audit object, so
they are reused as-is with the audit read from the lead row instead of the DB. New:
`SignupWall` — the blurred overlay with one button. The blur renders **placeholder bars,
not the real strings under a CSS filter** — a blurred DOM node still hands the text to
anyone who opens devtools, and holding that back is the entire job of the wall.

### 6.6 The gate and the claim

**Industry modal** (`ConfirmIndustryModal`): reuses `IndustryDropdown` with
`needsConfirmation`, prefilled from `classifyIndustry`'s answer. One purpose, stated
plainly: Meta puts credit, employment, housing and political ads in special categories with
different rules, so it has to be right before anything runs. Mounted at every "Complete
signup" affordance — chat button, panel wall, integrations Connect — so the question is
asked once and once only. Written to `onboarding_leads.industry`.

**Signup**: `/signup?lead=<token>` — email prefilled from the lead, the token carried through
the OAuth round trip in the same `blot_lead` cookie that survives the email-confirmation hop
(the trick `blot_pending_site` already uses). Copy in `src/content/signup.js`:

```
sub: "Sign up to see your brand and landing page recommendations."
```

...replacing *"Get a free brand and landing page audit the moment you sign up"* — now a
promise about work already delivered.

**`POST /api/onboarding/claim`** — called from `/auth/callback` and from the email-confirm
landing, idempotent on `claimed_by`:

1. `business_profiles` + `branding` ← `lead.brand` (replays the persistence half of
   `brand-kit/import`; the logo is re-fetched from its URL into `assets` — cheap, no crawl)
2. `landing_page_audits` ← `lead.audit`, then `persistPageShots` from the stored Firecrawl
   URLs. If those have expired (they came back a week later off an email), the audit lands
   without pictures — which the viewer already handles.
3. `survey_responses` + `user_profiles.onboarding_state.survey` ← `lead.survey`, through the
   existing `surveyColumns.js` / `surveyResponse.js` writers
4. `user_profiles.onboarding_state` ← `websiteUrl`, `businessConfirmed: true`, `industry`
5. `claimed_by`, `claimed_at` stamped

To keep this honest, the persistence half of `/api/brand-kit/import` is extracted into
`src/services/brand/persistBrandKit.js` and called from both places. That route is 850 lines
today; this is the one refactor in the plan and it is load-bearing, because two copies of
"how a brand kit is written" is how a claimed account ends up subtly different from an
imported one.

**After the claim**, the visitor is back in `/onboarding`, signed in, wall down. Remaining:
the paywall (`PaywallStep`, unchanged) → `/home`. The old `website-url`, `survey-*` and
`confirm` steps are dead and get deleted; `NameStep` survives (Google gives a name, email
signups do not). `lib/onboarding/steps.js` shrinks to `["your-name", "shopify-products"?,
"paywall"]` — and per the ⚠️ in memory, the admin Users tab reads that same file, so its
phase reporting follows automatically.

### 6.7 Cost and abuse

Dropping the chat model removes the per-visitor *conversation* cost entirely, but the
analysis was always the expensive half and it is unchanged. A visitor who types a URL costs
us, before they have given us anything but an email:

| | |
|---|---|
| `smartCrawlBrand` | up to 7 Firecrawl page scrapes |
| brand + visual + industry | 3 LLM calls |
| `auditLandingPage` | 2 Firecrawl scrapes, a PageSpeed run, 1 vision call over both viewports |

Call it **$0.40–$1.00 a visitor**, unauthenticated, on a public URL. Ten thousand scripted
hits is a five-figure Firecrawl bill.

Controls, all in this plan, none optional:
1. **Per-IP**: 3 analyses / hour, 10 / day (hashed IP on the lead row).
2. **Global daily cap** via the existing `checkDailyLimit` counter — a new
   `ONBOARDING_ANALYSES` limit, default 500/day. Over it the flow still runs, but the
   analysis is deferred to after signup and the script says so.
3. **Domain dedupe**: an unclaimed lead for the same domain inside 7 days reuses its `brand`
   and `audit` rather than re-crawling. The same judgment `AUDIT_REUSE_WINDOW_MS` makes.
4. **Email required before the crawl starts.** Already in your flow; it is also the cheapest
   filter we have.
5. `isBlockedUrl` (SSRF) on every URL, as the existing routes do.
6. **Vercel BotID** on `/api/onboarding/analyze` if you want a real gate — worth a
   conversation, not in this plan.

### 6.8 The welcome screen

`WelcomeOverlay` gains two cards above the existing tour content:

- **"Review your landing page analysis"** → `openPanel("landing", { auditId })`
- **"Review your brand kit"** → `openPanel("brandkit", { tab: "business" })`

Both open the panel *over* the welcome view without dismissing it — already how the overlay
behaves (`z-30` panel over `z-20` tour, per its own comment), so this is card markup plus
two handlers, not new machinery. The right half stays `WelcomeChat` exactly as it is.

---

## 7. Work list

**New — schema and server**
```
supabase/migrations/20260830_create_onboarding_leads.sql
src/lib/onboarding/leadToken.js            cookie + token mint/read
src/lib/onboarding/leadScript.js           the scripted reducer (pure, no React)
src/lib/onboarding/leadStore.js            the only file that touches onboarding_leads
src/content/onboardingScript.js            every word Blot says on the public page
src/app/api/onboarding/lead/route.js       POST create / GET read / PATCH update
src/app/api/onboarding/identify/route.js   fast one-page read → name, logo, one-liner
src/app/api/onboarding/analyze/route.js    NDJSON: brand ‖ page
src/app/api/onboarding/claim/route.js      lead → account
src/services/brand/persistBrandKit.js      extracted from brand-kit/import
```

**New — client**
```
src/app/onboarding/{layout,page}.jsx
src/components/features/onboarding/LeadFlow/LeadFlow.jsx           shell + animation
src/components/features/onboarding/LeadFlow/StartCard.jsx          email + website
src/components/features/onboarding/LeadFlow/Transcript/…           messages, typing beat
src/components/features/onboarding/LeadFlow/cards/ConfirmSiteCard.jsx
src/components/features/onboarding/LeadFlow/cards/SurveyWizardCard.jsx
src/components/features/onboarding/LeadFlow/cards/IntegrationsCard.jsx
src/components/features/onboarding/LeadFlow/cards/QuestionsCard.jsx    the curated four
src/components/features/onboarding/LeadFlow/cards/FinishSignupCard.jsx
src/components/features/onboarding/LeadPanel/LeadPanel.jsx         2 tabs
src/components/features/onboarding/LeadPanel/AnalysisChecklist.jsx checkmarks
src/components/features/onboarding/LeadPanel/LeadSectionRail.jsx   vertical file nav
src/components/features/onboarding/LeadPanel/SignupWall.jsx        the blur
src/components/features/onboarding/ConfirmIndustryModal.jsx
src/hooks/onboarding/useLeadBrandKit.js    duck-types useBrandKit
src/hooks/onboarding/useLead.js            SWR over /api/onboarding/lead
```

**Modified**
```
src/middleware.js                          /onboarding public
src/lib/utils/guardedRoutes.js             drop /onboarding
src/hooks/auth/useAuthGate.js              openSignup → /onboarding
src/app/blog/layout.jsx                    its own copy of the split
src/app/(platform)/layout.jsx              delete the isOnboarding fork
src/lib/onboarding/steps.js                flow shrinks to post-signup steps
src/components/features/onboarding/OnboardingFlow/OnboardingFlow.jsx   dead steps out
src/content/signup.js                      form.sub + §4.3
src/components/features/signup/SignupPage/SignupForm.jsx              email prefill from lead
src/app/auth/callback/route.js             claim on the way in
src/app/api/brand-kit/import/route.js      persistence extracted
src/components/features/home/WelcomeOverlay/WelcomeOverlay.jsx        two cards
src/lib/utils/rateLimit.js                 ONBOARDING_ANALYSES
```

**Deleted**: `WebsiteUrlStep/`, `SurveyStep/`, `ConfirmBusinessStep.jsx`,
`BrandReviewContent.jsx`, `ReviewSkeleton/`, `ImportStatusBanner.jsx` — all superseded.

---

## 8. Phasing

| Phase | Ships | You can click |
|---|---|---|
| **1** ✅ | Migration, public route, step 1, lead + cookie, identify card, NDJSON analysis, left-panel checklist, rate limits | The whole anonymous read, end to end, with a plain results dump |
| **2** ✅ | `leadScript` reducer, `onboardingScript` copy, transcript + typing beat, survey wizard, integrations card, questions card | The real conversation |
| **3** ✅ | Brand-kit tab (3 reused tabs + rail), page-analysis tab, the blur wall | The finished panel |
| **4** ✅ | Industry modal, signup copy + prefill, `persistBrandKit` extraction, claim route, resume-after-signup | Sign up and find your audit waiting |
| **5** ✅ | Welcome-screen cards, old-flow deletion, `steps.js` shrink, tests | Done |

Phases 1–3 touch no existing user-facing path — the current signup and onboarding keep
working the whole time. **Phase 4 is the switch.** `useAuthGate.openSignup` flipping to
`/start` is a one-line change and a one-line revert, so that is where the rollback lever
lives.

### Phase 1 — landed 2026-08-30

Built: the migration, `/start`, `leadToken` + `leadStore`, the three API routes
(`lead`, `identify`, `analyze`), `analyzeBrandFromUrl`, `useLead`, `LeadFlow`,
`StartCard`, `ConfirmSiteCard`, `LeadPanel` + `AnalysisChecklist`, and the
`ONBOARDING_ANALYSES` cap. 7,051 tests pass, 0 lint errors.

⚠️ **Blocked on you: `supabase/migrations/20260830_create_onboarding_leads.sql` is NOT
applied.** Verified absent from the live database. Every route 500s until it is.

⚠️ **Not clicked in a browser.** Three `next-server` processes are listening locally and
all of them return an empty reply, so this is verified by lint and the suite, not by a
real request against a real site.

Two things found on the way in, both fixed:

1. **`meterCoverage.test.js` could be satisfied by a comment.** `METERS_ITSELF` was
   `/\bmeter\b/`, so any file that so much as mentioned metering passed the guard —
   found when `analyzeBrandFromUrl.js` sailed through on the strength of a comment saying
   it deliberately has no meter. Tightened to match `meter` as code (`meter:`, `meter,`,
   `meter)`, `meter}`, `meter =`). Two pre-existing files (`services/fal/removeBackground.js`,
   `services/fal/upscaleImage.js`) were passing on prose and are genuinely metered — they
   now match for the right reason.
2. **A new `UNMETERED_BY_DESIGN` list**, separate from `COVERED_BY_SCOPE`. "Covered" means
   somebody pays via an outer scope; these mean nobody pays, on purpose, because there is
   no account yet. Every entry has to name its cap — there is a test for that — because a
   credit balance is what bounds every other spender in that file and these have only rate
   limits.

### Phase 2 — landed 2026-08-30

Built: `content/onboardingScript.js` (every word Blot says), `lib/onboarding/leadScript.js`
(the pure reducer), `Transcript` with the typing beat, and the four cards — survey wizard,
integrations, curated questions, finish signup. 28 reducer tests; 7,079 total pass.

**The conversation is a walk over an event list.** `buildConversation(transcript)` is pure:
no React, no fetch, no clock, no randomness. `Conversation.jsx` is the only place events are
appended. That split is why resume is exact rather than approximate.

⚠️ **"The analysis finished" is an EVENT, not a flag.** An earlier design passed it in live,
which made the waiting line vanish from the transcript the moment the analysis landed —
deleting a sentence the visitor had already read, mid-scroll. There is a regression test.

⚠️ **`analysis_ready` is triggered by `lead.stage`, not by the NDJSON stream closing.**
Someone who reloads mid-analysis has no stream to hear finish, and a dropped connection would
otherwise leave the conversation hanging forever. The row is what is true in both cases.
It also waits for the integrations card to be behind them, so it cannot talk over a survey
question they are halfway through.

⚠️ **The transcript is memoised on its CONTENT, not its reference.** SWR hands back a fresh
array each revalidation, and that array feeds the reveal timer — a new identity every render
restarts the timer and the typing beat never completes.

⚠️ **The visitor's bubble is `bg-raised`, not `bg-coal`.** The platform chat boxes the user
turn in coal, but coal is a fixed anchor that does not flip with the theme and `/start` is
force-dark, so coal on the dark ground is near enough invisible. Same class of bug as the
signup page's 1.0:1 submit button.

**Phase 2 is genuinely end to end.** Both Connect buttons and the finish card route through
one `handleFinishSignup`, which pushes `/signup` today — the honest behaviour, since a token
needs an owner. Phase 4 puts the industry gate in front of that single handler and runs the
real OAuth on the way back, rather than in front of whichever entry points someone remembered.

Three copy assertions are enforced by test, not by review: no em dashes or semicolons, no
"free trial", and never "conversion rate".

### Phase 3 — landed 2026-08-30

Built: `useLeadBrandKit` + `leadBrandShape` (the mapping, pure and tested), `LeadBrandKit`,
`LeadSectionRail`, `LeadAuditReport`, `SignupWall`, and `LeadPanel` rewritten as two tabs.
13 new tests; 7,092 total pass.

**The reuse held up.** `VoiceTab` and `AvatarTab` render verbatim off a duck-typed `brandKit`
prop — they call no hooks of their own, so nothing had to be loosened. Business goes through
`BusinessContextSection` directly rather than `BusinessTab`, because `BusinessTab` wires in
`ServiceAreaField`, which fetches on an authenticated hook and would 401 on a public page.
`SpeedBlock`, `WorkingList` and `presentVerdict` come straight from the Landing Page panel,
so Google's number and the verdict wording are identical before and after signup.

Two additive props on existing components, both defaulting to today's behaviour:
`BusinessContextSection` gained `hideAddress` (a street address is a local-targeting setting,
not part of "here is what I learned about you"), and `AnalysisChecklist` gained `compact`.

⚠️ **`SignupWall` draws fake bars, never real findings under a blur.** The findings are not
in the payload at all — `toPublicAudit` strips them server-side — so there is nothing on the
page to un-blur. The counts ARE real, which is what separates a wall from a bluff.

⚠️ **`leadBrandShape.js` exists because that mapping fails SILENTLY.** The tabs render
whatever they are handed, so a renamed key produces an empty field, not an error — and an
empty field here reads as "Blot found nothing about my business" rather than as a bug. The
round trip is tested in both directions: every readable feedstock field has a writable key,
or an edit saves into a key nothing reads.

⚠️ **The brand read is EDITABLE before signup, not a preview.** Corrections go to the lead row
and ride into the account at claim. The overlay is never cleared on save — clearing it hands
control back to SWR's cache, which is a round trip behind, and the symptom is a textarea
flashing back to the old sentence a beat after you stop typing.

⚠️ **No colours, typography or logo section.** Those live in `assets` and Supabase storage,
which need a user id to write to. Business, voice and avatar are what the brief asked for and
also the three that survive with no account.

**No React testing library in this repo** (node test environment), so component rendering is
not covered. That is why the mapping was extracted into pure code rather than left in the hook.

### Phase 4 — landed 2026-08-30. THE LIVE PATH IS NOW FLIPPED.

`useAuthGate.openSignup` points at `/start`. Every "Sign up" on the site now enters
onboarding first. Reverting that one line takes the whole project out of the path with no
other file touched.

Built: `persistBrandKit` (extracted), the claim route, `ConfirmIndustryModal`, `ClaimLead`,
signup prefill + copy, and the flip. 7 new tests; 7,099 total pass.

**The refactor.** `api/brand-kit/import/route.js` went 858 → 574 lines. `fetchAndSaveLogo`,
`ensureBusinessProfile` and all the brand writes moved to `services/brand/persistBrandKit.js`,
which the claim also calls — so a claimed account and an imported one land in identical
columns. One real bug fixed on the way: an intermediate version passed a pre-fetched
`businessProfileId` and skipped `ensureBusinessProfile`, which also creates the BRANDING row
when it is missing. It can be missing while the profile exists (Shopify hydration creates the
profile alone), and the symptom would have been a brand kit that saves its business row and
silently drops every colour, font and voice field.

⚠️ **The claim runs from the platform layout, NOT `/auth/callback`.** There are two ways into
a new account — the Google round trip and an email confirmation link opened in whatever
browser — and only one goes through the callback. `ClaimLead` sits on the first authenticated
page, which both reach. It also keeps the claim off the critical path of signing in: the
callback already does credit grants, referral attribution and an awaited push, and a failure
there is a failed login. Mounted on BOTH layout branches (new accounts land on `/onboarding`,
returning ones on `/home`).

⚠️ **Idempotency is in Postgres, not in JS.** `markClaimed` updates `WHERE claimed_by IS
NULL`. A read-then-write is exactly the window where a callback and a page load on the same
cookie both see "unclaimed" and both write a brand kit.

⚠️ **`auditLandingPage` gained `shot_sources`** — the two capture URLs, without the tiles.
The pre-signup read runs with `storage: null` (the page-shots bucket is keyed by user folder),
so the evidence would be lost when Firecrawl expires those links. The claim re-renders from
here once a folder exists. NOT `scraped.viewports`, which carries the tiled image data and
would go into a JSONB column. `storeAudit` names its columns, so it never reaches the table.

⚠️ **The lead is read server-side from the httpOnly cookie in `/signup/page.jsx`. Never a
query parameter.** A token in a URL lands in browser history, in the Referer header on every
outbound click, and in the logs of anything in between — and this one grants read access to
someone's email address and paid-for analysis.

**A 5xx on lead creation routes the visitor straight to `/signup`.** Every "Sign up" now lands
on a page whose first action is a database write, so a broken lead store would otherwise make
creating an account impossible. 4xx stays put — a rejected email or a rate limit is about what
they typed, and bouncing them would look like the page ignored them. This also means **the
unapplied migration degrades rather than blocks**: signup still works, onboarding-first just
does not happen.

**`content/__tests__/signupPromises.test.js` guards the trial copy.** When the 7-day trial
actually ships, change the copy AND delete that test in the same commit. Deleting it alone is
the failure mode it exists to catch.

### Phase 5 — landed 2026-08-30. All five phases complete.

Built: `WelcomeReview` (the two review cards), the `WelcomeOverlay` branch, and the
conditional rewrite of `steps.js`. 12 new tests; 7,111 total pass.

⚠️ **THE OLD STEPS ARE SKIPPED, NOT DELETED — a deviation from §6.6 of this plan, on purpose.**
The plan said to delete `website-url`, `survey-*` and `confirm`. That assumed everyone arrives
through /start. They do not: the Phase 4 fallback deliberately routes a visitor to `/signup`
when the lead store is unavailable, and stale links and bookmarks reach it too. For those
accounts these steps are the ONLY place the website and the survey are ever asked, and
deleting them would drop an account into the product with no site on file.

⚠️ **The skipping is gated on `claimedFromLead`, NOT on whether the answer is present.** This
is the one genuinely dangerous thing in Phase 5 and the tests caught it. The first version
skipped `website-url` whenever `websiteUrl` was set — but the OLD website step writes exactly
that field when it is answered. Every account already mid-onboarding would have lost a step
from under it, and their stored `currentStep` would have pointed one place further along:
someone sitting on the name step would have come back to the survey. `claimedFromLead` is
stamped by the claim route and by nothing else, so every pre-existing account walks the
original flow unchanged, step for step and number for number. All nine pre-existing
`onboardingPhase` tests pass untouched, which is the signal that held.

⚠️ **A second, pre-existing bug found by the same test.** `resolveStep` clamped `currentStep`
at the top but not the bottom, and `|| 1` does not catch a negative because `-5` is truthy. A
stored step of 0 or below produced `steps[-1]` — undefined — and rendered an onboarding screen
with nothing on it and no way forward. Now clamped at both ends.

**The welcome screen is a branch, not a replacement.** An account with a claimed audit or
brand kit opens on the two review cards; one that arrived through `/signup` directly still
gets the four-step tour, which is still exactly right for it. The panel opens *over* the
welcome screen rather than navigating away, which is already how the overlay behaves.

⚠️ **`WelcomeReview` prints a plain count, not a severity breakdown.** The history route sends
`finding_count` and drops the findings, so the severities are not there to print. A first
version manufactured them — a list of fake "important" findings fed to `countLine` — which
would have labelled a critical problem "worth fixing" on the first screen of a new account.

### Verified live, 2026-08-30

Migration applied and the flow driven end to end against a real dev server.

| Step | Result |
|---|---|
| Schema | 16 columns, RLS on, **0 policies**, **0 grants to anon/authenticated**, 5 indexes |
| `leadStore` (30 checks, real table) | all pass — whitelist rejects `claimed_by`/`token`/`ip_hash`, wall strips findings, `markClaimed` second caller gets `null`, www/bare host reuse matches |
| `POST /lead` | validation + normalization + httpOnly cookie ✓ |
| `POST /identify` | **10.5s** — name, logo, real one-sentence description |
| `POST /analyze` | **43s**, both halves in parallel, 4 pages, industry "Technology & SaaS", brand + audit both stored |
| Wall, live | 0 findings sent, `locked_findings: 4`, counts `{important: 3, minor: 1}`, no token or ip_hash in the payload |

⚠️ **The `page_type` came back as "free trial signup for an AI Meta ads tool", not "a
checkout".** That is the blot.dev failure from [[project_landing_page_panel]] not recurring:
passing `identity` as the audit's business context works.

**Two things the live run corrected in this document:**

1. **identify is ~10s, not "~4 seconds".** Almost all of it is the Firecrawl page. The
   visitor sits on the start card for that whole time, so the card needs a real progress
   state, not a spinner. Header comments saying "four seconds" are now wrong.
2. **The `fast` chain's head is a REASONING model and it broke this.** `o4-mini` spent the
   entire `maxOutputTokens` budget on reasoning and returned an empty string — 64/64 at a 120
   cap, 576/576 at 600, `finishReason: "length"` both times — so identify silently fell back
   to the meta description and burned 4s doing it. `generateTextWithFallback` now takes a
   `preferredModel` third argument (matching `streamTextWithFallback`, which always had one;
   the asymmetry was the trap) and the caption asks for `gemini-3.1-flash-lite`.

**Still not verified:** the claim over HTTP (needs a real session), and every UI surface —
nothing has been looked at in a browser.

Tests: the `leadScript` reducer (every branch — this is now the brain, so it carries the
weight the model would have), `leadToken`, claim idempotency, URL validation, the rate
limiter. Existing suite is 6629 tests and must stay green.

---

## 9. Calls I am taking unless you object

1. **Step-1 copy** says speed + judgment, never "conversion rate" (§4.1).
2. **The blur split** in §4.2 — verdict, speed, what's working and the counts are free; the
   findings are the wall.
3. **`NameStep` survives**, after signup. Google fills it; email signups get asked.
4. **The paywall stays** the last screen after signup, unchanged.
5. **Signup copy** is "Start free. No card required." until the trial exists (§4.3).

---

## 10. Not in this plan

- **Any LLM the visitor can talk to.** Removed in round 2. The invariant to preserve: no
  text a visitor typed ever reaches a model.
- **The 7-day free trial.** Deferred to after this ships — `trial_period_days` on checkout,
  `trialing` in the webhook, and a decision about whether the challenge window starts at
  trial start or first charge.
- Meta/Shopify OAuth for signed-out visitors — gated at Connect instead.
- Emailing captured leads who bounce. The table makes it possible; sending is separate work
  with CAN-SPAM implications.
- Bot protection beyond IP + global caps.
- Any change to `runBlot`, the campaign builder, or the analyzer.
