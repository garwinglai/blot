# External Integrations

**Analysis Date:** 2025-03-03

## APIs & External Services

**AI Model Providers:**
- **Anthropic (Claude)** - Primary LLM for chat, reasoning
  - SDK: `@ai-sdk/anthropic`
  - Models: Claude Sonnet 4, Claude Haiku 4.5
  - Auth: `ANTHROPIC_API_KEY` (env var, set via Vercel)
  - Registry: `src/lib/ai/core/modelRegistry.js`
  - Supports extended thinking (4000 token budget)

- **OpenAI (via OpenRouter)** - Secondary LLM chain
  - SDK: `@openrouter/ai-sdk-provider`
  - Models: GPT-5.2, o4-mini
  - Auth: `OPENROUTER_API_KEY`
  - Router: `src/lib/ai/core/router.js` (implements fallback chains on 429/402/503 errors)

- **Google Gemini** - Tertiary LLM with vision
  - SDK: `@ai-sdk/google`
  - Models: Gemini 2.5 Pro, Gemini 2.5 Flash
  - Auth: `GOOGLE_AI_KEY` (implicit)
  - Fallback chain: `CHAINS.vision` prioritizes GPT-5.2 → Gemini Pro → Claude Sonnet

**Image Generation & Editing:**
- **Fal.ai** - Flux image generation and manipulation
  - SDK: `@fal-ai/client`
  - Client initialization: `src/services/fal/client.js`
  - Auth: `FAL_API_KEY`
  - Operations: `src/services/fal/generate.js`, `src/services/fal/edit.js`, `src/services/fal/decompose.js`
  - Tools: Image generation (`propose_image_request`), background removal, layer extraction

**Web Scraping & Search:**
- **Firecrawl** - LLM-friendly web scraping and extraction
  - SDK: `@mendable/firecrawl-js`
  - Client: `src/services/firecrawl/client.js`
  - Auth: `FIRECRAWL_API_KEY`
  - Use case: Extract company data for lead research (`extractCompanyData`, `searchAndExtract`)

- **Exa** - Neural search (semantic web search)
  - SDK: `exa-js`
  - Client: `src/services/exa/client.js`
  - Auth: `EXA_API_KEY`
  - Use case: Find company URLs (`searchCompanyUrls`)

- **Tavily** - Real-time web search for chat context
  - SDK: `@tavily/core`
  - Client: `src/services/tavily/client.js`
  - Auth: `TAVILY_API_KEY`
  - Integration: `src/lib/ai/tools/webSearch.js` (pre-fetches results for system prompt injection)
  - Called by: `classifyNeedsWebSearch()` in intent router

## Data Storage

**Databases:**
- **Supabase (PostgreSQL)** - Primary database
  - Connection: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (browser client), `SUPABASE_SECRET_KEY` (server)
  - Client SDKs: `@supabase/supabase-js` (browser), `@supabase/ssr` (Next.js SSR)
  - Server client: `src/services/database/server.js` (uses SSR helper for cookie-based auth)
  - Browser client: `src/services/database/client.js`
  - Tables:
    - `conversations` - Chat history
    - `user_integrations` - Meta OAuth tokens and account IDs
    - `campaign_drafts` - Draft campaigns from chat
    - `campaign_plans` - Structured campaign plans (Phase 2 feature in `supabase/migrations/20260301_create_campaign_plans.sql`)
    - `lead_searches` - Saved lead research queries
    - Implicit: users (from `auth.users`), brand_kits, assets, etc.

**File Storage:**
- **Supabase Storage** - Image and asset uploads
  - Accessed via Supabase client
  - Referenced in `next.config.mjs` as trusted image domain: `jiklkgvobzaaeinivwhm.supabase.co`

**Caching:**
- **SWR (Stale-While-Revalidate)** - Client-side data fetching cache
  - Hooks: All data fetching in `src/hooks/` uses SWR
  - Example: `src/hooks/chat/useChat.js`, `src/hooks/usePlan.js`
  - In-memory cache with background revalidation

## Authentication & Identity

**Auth Provider:**
- **Supabase Auth** - OAuth and email/password authentication
  - Providers: Google OAuth (primary), email-based
  - Implementation:
    - Server-side: `src/middleware.js` validates sessions via Supabase client
    - Callbacks: `src/app/auth/callback/route.js` (OAuth callback)
    - Route protection: Middleware enforces `@blot.dev` domain allowlist
    - User context: `src/lib/utils/withAuth.js` (`getAuthUser()` helper)

**OAuth & Account Linking:**
- **Meta Marketing API OAuth** - Multi-step integration flow
  - OAuth flow: `src/services/integrations/meta/oauth.js`
  - Callback: `src/app/api/integrations/meta/callback/route.js`
  - Token exchange: `exchangeCodeForToken()`, `getLongLivedToken()`
  - Storage: Access tokens persisted in `user_integrations` table via Supabase
  - State validation: CSRF protection with state token in cookies

## Ads Platform

**Meta Marketing API (Facebook/Instagram Ads):**
- Base URL: `https://graph.facebook.com/v21.0`
- Auth: OAuth 2.0 with long-lived user tokens stored per user
- Credentials: `META_APP_ID`, `META_APP_SECRET`
- Client factory: `src/services/integrations/meta/oauth.js` → `createMetaClient(accessToken)`
- Operations exposed in `src/services/meta/index.js`:

  **Campaigns:**
  - Create, read, update, archive, copy
  - Budget management (daily/lifetime)
  - Performance insights by campaign
  - Functions: `createCampaign()`, `updateCampaign()`, `getCampaignInsights()`, etc.

  **Ad Sets:**
  - Targeting configuration (demographics, interests, locations, device types)
  - Budget and schedule
  - Optimization strategy and delivery
  - Functions: `createAdSet()`, `updateAdSet()`, `getDeliveryEstimate()`, etc.

  **Ads & Creatives:**
  - Ad copy, CTAs, and preview generation
  - Multiple creative variations
  - Functions: `createAd()`, `createCreative()`, `getAdPreviews()`, etc.

  **Analytics:**
  - Insights with demographic/placement/device breakdowns
  - Time-based aggregation (daily/weekly/monthly)
  - Functions: `getInsightsWithBreakdowns()`, `getInsightsByDemographics()`, etc.
  - Constants: `BREAKDOWN_TYPES`, `DATE_PRESETS`, `ACTION_TYPES`

- Form-encoded requests: All POST bodies use `application/x-www-form-urlencoded` (Meta requirement)
- Response normalization: No access tokens logged or exposed in responses

## Email Service

**Resend** - Transactional email delivery
- SDK: `resend` package
- Auth: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- Service: `src/services/email/index.js` → `sendWaitlistConfirmationEmail()`

## Monitoring & Observability

**Error Tracking:**
- Not detected (no Sentry, Rollbar, or similar configured)

**Analytics:**
- **Vercel Web Analytics** - Built-in pageview and performance tracking
- **Vercel Speed Insights** - Core Web Vitals monitoring
- Imported in app root: `@vercel/analytics`, `@vercel/speed-insights`

**Logs:**
- Console logging via `console.log()`, `console.error()`
- Example: `[webSearch] Tavily error:`, `[Meta Callback] OAuth error:`, etc.
- No centralized log aggregation detected

## CI/CD & Deployment

**Hosting:**
- **Vercel** - Full-stack Next.js deployment
  - Environment: Pro plan with ~5 min max function duration (per CLAUDE.md)
  - Source: Next.js App Router fully compatible
  - Env var reference: `process.env.VERCEL_URL` (used for app URL fallback)

**CI Pipeline:**
- Not explicitly configured in codebase
- Assumed: Vercel auto-deploys on git push to connected repository

**Build Process:**
- `npm run build` - Next.js production build
- `npm run dev` - Local development with hot reload
- `npm start` - Start production server locally

## API Routes & Webhooks

**Incoming Endpoints:**
- `POST /api/chat/stream` - Chat streaming with SSE
  - Auth: User session required
  - Rate limiting: Per-user token limits checked
  - Handler: `src/app/api/chat/stream/route.js`, `src/app/api/chat/stream/streamHandler.js`

- `GET /api/integrations/meta/callback` - Meta OAuth callback
  - State validation: CSRF token check
  - Token exchange: Converts short-lived code to long-lived token
  - Storage: Persists to Supabase `user_integrations` table

- Campaign/Creative Management Routes:
  - `POST /api/campaign-drafts` - Save draft campaigns
  - `GET /api/campaigns` - List user campaigns
  - `POST /api/ads/*` - Create/update ads
  - Handler: Standard Next.js API pattern

- `POST /api/plans` - Create campaign plan (Phase 2)
- `PATCH /api/plans/[id]` - Update campaign plan
- `POST /api/plans/[id]/approve` - Approve plan
- `POST /api/plans/[id]/push` - Push plan to Meta

- `POST /api/images/generate` - Image generation requests (Fal integration)

**Outgoing Webhooks:**
- Not detected (no webhook registration or event emission in codebase)
- Meta actions are synchronous API calls, not event-driven

## Rate Limiting

**Implementation:**
- Per-user token limits: `src/lib/utils/rateLimit.js`
- Limit types: `chat_tokens` (daily)
- Check on every chat stream: `checkDailyLimit()`
- Increment after completion: `incrementUsage()`

## Environment Configuration

**Required Environment Variables:**
Core (always required):
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase API endpoint
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` - Browser-safe Supabase key (respects RLS)
- `SUPABASE_SECRET_KEY` - Server-only admin key, bypasses RLS (SECRETS)
- `PAGE_PASS_SECRET` - HMAC signing key for landing-page passes (SECRETS)

AI/LLM:
- `OPENROUTER_API_KEY` - OpenRouter for OpenAI models
- `ANTHROPIC_API_KEY` - Direct Anthropic access (derived)
- `GOOGLE_AI_KEY` - Direct Google access (derived)

Image Generation:
- `FAL_API_KEY` - Fal.ai API key

Web Services:
- `FIRECRAWL_API_KEY` - Web scraping
- `EXA_API_KEY` - Neural search
- `TAVILY_API_KEY` - Real-time search

Meta Ads:
- `META_APP_ID` - Meta OAuth app ID
- `META_APP_SECRET` - Meta OAuth app secret (SECRETS)

Email:
- `RESEND_API_KEY` - Email delivery (SECRETS)
- `RESEND_FROM_EMAIL` - Sender email address

Notion (optional):
- `NOTION_TOKEN` - Notion API token (SECRETS, optional)
- `NOTION_BLOG_DATABASE_ID` - Notion database ID for blog posts

App:
- `NEXT_PUBLIC_APP_URL` - Public app URL (for OAuth redirects, analytics)
- `NODE_ENV` - Environment (development/production)
- `VERCEL_URL` - Vercel auto-injected URL

**Secrets Location:**
- Local development: `.env.local` (Git ignored, never committed)
- Production: Vercel Environment Variables (encrypted at rest)
- Never logged or exposed in responses (enforced in `src/services/meta/campaigns/write.js`, etc.)

---

*Integration audit: 2025-03-03*
