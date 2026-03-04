# Codebase Concerns

**Analysis Date:** 2026-03-03

## Tech Debt

**Unmanaged background database operations:**
- Issue: Fire-and-forget database mutations in `src/app/api/chat/stream/streamHandler.js` (lines 217-232, 277) use `.then()` without error handling
- Files: `src/app/api/chat/stream/streamHandler.js`
- Impact: Failed database writes (message persistence, conversation metadata updates) are silently logged but don't notify user or retry. User may lose chat history or state inconsistencies between frontend/backend.
- Fix approach: Convert to `await` calls with explicit error handling and user-facing feedback for persistence failures. Consider idempotency keys for duplicate protection during retries.

**No test coverage:**
- Issue: Zero automated tests configured in the codebase (no Jest, Vitest, or similar)
- Files: All code paths in `src/`, `src/lib/`, `src/app/api/`
- Impact: High-risk regressions in complex pipeline code (ad generation, campaign drafts, creative batches) go undetected. No safety net for refactoring core logic like `src/lib/ai/`, `src/lib/ads/pipeline/`, or intent routing.
- Fix approach: Set up Vitest + establish baseline tests for: (1) API route error handling, (2) AI tool execution flows, (3) state machine transitions (budget→audience→images), (4) database persistence with schema changes. Prioritize campaign creation and payment-related operations first.

**Monolithic/oversized files:**
- Issue: 9 files exceed 600+ lines, with largest at 982 lines
- Files: `src/lib/ads/pipeline/typography/treatments.js` (982), `src/lib/ads/pipeline/cohesion/colorMatch.js` (958), `src/lib/ads/pipeline/steps/composite.js` (944), `src/app/api/brand-kit/import/route.js` (757), `src/lib/ads/pipeline/steps/typography.js` (697)
- Impact: Difficult to debug, high cyclomatic complexity, slow to load, hard to unit test, difficult to maintain styling rules and logic. Color matching and typography decisions are tightly coupled.
- Fix approach: Break monolithic files into smaller modules by responsibility: (1) `treatments.js` → split compatibility matrix + treatment definitions, (2) `colorMatch.js` → separate color algorithms (temp, luminosity, saturation) into utility modules, (3) `composite.js` → split render logic from composition calculation, (4) `typography.js` → extract decision engine from renderer.

**JSON parsing in creative pipeline:**
- Issue: Multiple ad generation steps rely on `safeJsonParser()` that attempts recovery but doesn't guarantee valid output
- Files: `src/lib/ads/pipeline/steps/colorGrade.js` (289), `src/lib/ads/pipeline/steps/heroHandling.js` (242), `src/lib/ads/pipeline/utils/jsonParser.js`
- Impact: Malformed JSON from Claude → partial/invalid ad metadata → downstream rendering bugs or UI crashes. No clear error propagation to user.
- Fix approach: Add structured response validation with retry logic. When JSON parsing fails after recovery attempts, fall back to deterministic defaults (e.g., default color palette) rather than returning corrupted partial objects. Log full response for debugging.

**Missing type safety:**
- Issue: No TypeScript; heavy reliance on JSDoc type comments that aren't validated at build time
- Files: All files in `src/lib/ai/`, `src/lib/ads/`
- Impact: Type mismatches in tool parameters, missing null checks, incorrect metadata shapes passed between layers. Especially risky in `src/lib/ai/tools/` where tool execution parameters directly affect campaign creation.
- Fix approach: Consider gradual TypeScript migration starting with AI tool definitions and Supabase RPC return types. At minimum, add runtime schema validation (Zod) for external API responses and tool inputs.

---

## Known Bugs

**Plan document image generation timing issue:**
- Symptoms: Plan Agent can propose plan document before images are available, but FloatingPanel expects image URLs to exist when editing
- Files: `src/app/api/chat/stream/route.js` (lines 117-136), `src/lib/ai/prompts/planAgentPrompt.js`, `src/components/features/home/PlanBriefView/`
- Trigger: User says "create a plan" → Plan Agent proposes plan → status=draft → user clicks "Generate images" → race condition if edit request comes before image generation completes
- Workaround: UI disables edit button until status=ready (all images generated), but this is fragile
- Fix approach: Enforce strict status flow: draft → images_pending (locked for edits) → images_generated → ready. Add status validation in `PATCH /api/plans/[id]` to reject edits when status=images_pending.

**Conversation metadata inconsistency across agent types:**
- Symptoms: Different agent types (blottie, plan, analyst, strategy) store metadata differently or incompletely
- Files: `src/app/api/chat/stream/route.js` (lines 199-210), `src/app/api/chat/stream/streamHandler.js` (lines 238-276)
- Trigger: Switch between agents in same conversation → metadata field structure changes → frontend state getter fails
- Workaround: Frontend does defensive checks for undefined fields
- Fix approach: Define a single canonical `ConversationMetadata` schema (Zod/TypeScript interface) that all agents respect. Always merge new fields onto existing metadata rather than replacing.

**SSE client disconnect not fully handled:**
- Symptoms: If client disconnects mid-stream, background tasks still execute (inefficiently)
- Files: `src/app/api/chat/stream/streamHandler.js` (lines 63-79), `src/app/api/chat/stream/route.js` (line 280)
- Trigger: User closes browser or navigates away during creative generation (long-running)
- Impact: Continues processing ad generation, burning API credits on Fal/Claude for work user no longer wants
- Fix approach: Propagate AbortSignal from ReadableStream.close() into background task queues. Cancel Fal image generation jobs when client disconnect is detected.

---

## Security Considerations

**Supabase RLS assumed sufficient:**
- Risk: All database operations rely on Supabase RLS policies without additional server-side authorization checks
- Files: `src/app/api/**/*.js`, `src/hooks/**/*.js` (SWR data fetching)
- Current mitigation: Row-level security policies defined in migrations (e.g., `20260301_create_campaign_plans.sql`). Auth user ID always checked.
- Recommendations: (1) Audit RLS policies for edge cases (e.g., `conversation_id` set to NULL — can it be accessed?). (2) Add server-side authorization middleware that validates user owns the resource before executing any mutation. (3) Log authorization failures for investigation.

**Secrets in error responses:**
- Risk: Console.error() outputs may include sensitive data (API keys, full error objects with secrets)
- Files: Throughout `src/app/api/`, 150+ error log statements
- Current mitigation: Error messages are generic in user-facing responses
- Recommendations: (1) Never log full request bodies or error objects to console in production. (2) Implement structured logging that separates user-safe messages from internal debug info. (3) Sanitize error responses before returning to client (no stack traces, no env var values).

**Image URL validation missing:**
- Risk: User-provided image URLs in chat (`imageUrls`) are passed directly to vision models without validation
- Files: `src/app/api/chat/stream/streamHandler.js` (line 95-97), `src/components/features/chat/ChatInput/`
- Current mitigation: None explicit; URLs come from user file uploads (presumably within domain control)
- Recommendations: (1) Validate image URLs are HTTPS and from whitelisted domains (cdn.blot, AWS, etc.). (2) Reject data: URIs. (3) Scan uploaded images with abuse detection if using external URLs.

**Campaign draft budget validation:**
- Risk: Budget values from AI-proposed campaign drafts are used directly without guardrail enforcement
- Files: `src/lib/ads/business/extractBusinessMetrics.js`, `src/lib/ai/tools/proposeCampaignDraft.js` (line 366)
- Current mitigation: `src/config/blotGuardrails.js` defines MINIMUM_DAILY_BUDGET_CENTS, but unclear if always applied
- Recommendations: (1) Always validate proposed budget against guardrails before returning to user. (2) Add explicit guard in `POST /api/campaign-drafts/confirm` to reject budgets outside safe range. (3) Log guardrail violations for fraud detection.

---

## Performance Bottlenecks

**Image generation parallelization bottleneck:**
- Problem: Creative batch generation in `runCreativeBatchForDraft()` may generate multiple creative variations sequentially instead of in parallel
- Files: `src/lib/ads/creative/runCreativeBatchForDraft.js`, `src/lib/ads/pipeline/v3/stepExecutor.js`
- Cause: Fal.ai timeout wrapping with `Promise.race()` may prevent effective parallelization if multiple images are queued
- Impact: Creative batch takes 2-3x longer than necessary (impacts Vercel 5-min timeout on long campaigns)
- Improvement path: (1) Batch Fal image generation requests in parallel groups (e.g., 3-5 concurrent). (2) Implement queue-based generation with backpressure. (3) Profile step execution with logging to identify bottlenecks in typography/color steps.

**Ad pipeline CPU-bound operations:**
- Problem: Composite rendering (`src/lib/ads/pipeline/steps/composite.js`), typography decisions (`src/lib/ads/pipeline/steps/typography.js`), and color matching (`src/lib/ads/pipeline/cohesion/colorMatch.js`) are CPU-intensive
- Files: All 500+ line pipeline files
- Cause: Complex image transformations, color matching algorithms, text rendering in Node.js Canvas library
- Impact: Single request can use 500MB+ memory; long requests hit Vercel timeout (5 min). Requests may queue up during peak usage.
- Improvement path: (1) Cache typography decisions and color palettes to Redis keyed by brand_kit_id. (2) Pre-compute common decisions offline. (3) Implement request timeout + graceful degradation (simpler design if full pipeline times out). (4) Consider offloading heavy rendering to Lambda or separate worker service.

**Brand kit enrichment on every request:**
- Problem: `buildBrandKit()` is called on every chat request and fetches from Supabase + performs color analysis
- Files: `src/app/api/chat/stream/route.js` (lines 105-107, 139-142, 152-155), `src/lib/brand/buildBrandKit.js` (lines 34-35)
- Cause: Not cached; rebuilds visual profile from scratch each time
- Impact: Adds 500-1000ms latency per request for users with large brand kits (many assets/colors)
- Improvement path: (1) Cache brand kit in conversation metadata or Redis (TTL 1 hour). (2) Only rebuild on explicit brand kit update. (3) Lazy-load image assets; only fetch if needed by the tool.

**Web search called conditionally but not cached:**
- Problem: `fetchWebSearchResults()` called on most intent types but results aren't cached per conversation
- Files: `src/app/api/chat/stream/route.js` (lines 238-246), `src/lib/ai/tools/webSearch.js`
- Cause: No deduplication; if user asks similar questions in sequence, each triggers a new web search
- Impact: Exa.ai API rate limit pressure; unnecessary latency (~2-5s per search)
- Improvement path: Cache search results in conversation metadata with TTL. Check cache before calling web search. Only re-search if query differs significantly.

---

## Fragile Areas

**Campaign funnel state machine:**
- Files: `src/lib/ads/business/funnelStateMachine.js`, `src/app/api/chat/stream/route.js` (intent routing)
- Why fragile: Multiple code paths (blottie agent, plan agent, analyst agent) can mutate conversation metadata in different ways. Status transitions (e.g., pending_product_selection → campaign_draft) are implicit in tool execution, not explicit.
- Safe modification: (1) Make state transitions explicit with a `transitionFunnel()` function that validates allowed transitions. (2) Write state transition tests. (3) Log every state change to conversation metadata for debugging.
- Test coverage: No tests; intent detection and state machine logic is untested.

**Supabase schema and migrations:**
- Files: `supabase/migrations/`, especially latest: `20260301_create_campaign_plans.sql`
- Why fragile: 21 migration files with complex RLS policies. No test database to validate migrations. Schema can drift between local/staging/prod if migrations aren't applied consistently.
- Safe modification: (1) Always test migrations on a copy of production schema. (2) Add NOT NULL constraints and CHECK constraints to enforce data integrity (e.g., status enum). (3) Add indexes for any JOIN condition used in RLS policies.
- Test coverage: No automated migration testing.

**Tool execution error handling:**
- Files: `src/lib/ai/tools/proposeCampaignDraft.js`, `src/lib/ai/tools/proposePlanDocument.js`, all tools in `src/lib/ai/tools/`
- Why fragile: Tool errors may be partially handled (e.g., vision model fails → falls back to text) but error state isn't always propagated to user UI. UI may show incomplete data.
- Safe modification: (1) Define a clear error contract for each tool. (2) Always include `tool_error` in metadata if tool fails. (3) Emit error SSE event so frontend can show retry button.
- Test coverage: No tests; complex fallback chains untested.

**Image upload and format conversions:**
- Files: `src/app/api/brand-kit/import/route.js` (757 lines), `src/lib/ai/brand/imageClassification.js` (391 lines)
- Why fragile: Heavy reliance on external image libraries (Canvas, Konva). Format conversion failures (JPEG→PNG, resize) can corrupt images or cause OOM errors.
- Safe modification: (1) Add image validation before processing (MIME type, dimensions, file size). (2) Test with edge cases (1px image, 100MB TIFF, etc.). (3) Implement streaming for large files.
- Test coverage: No tests for image processing pipeline.

---

## Scaling Limits

**Vercel function duration limit (5 min):**
- Current capacity: Most chat requests complete <30s; creative batch generation takes 1-3 min depending on complexity
- Limit: Vercel Pro allows max 5 min (300s). Long creative batches with many variations may timeout.
- Scaling path: (1) Implement background job queue (Bull, RabbitMQ) for long-running tasks. (2) Return async task ID immediately; client polls for completion. (3) Use Vercel Cron or external scheduler for batch operations.

**Supabase concurrent connection limit:**
- Current capacity: Supabase free tier: ~100 concurrent connections
- Limit: During peak usage (multiple users generating ads), connection pool may exhaust
- Scaling path: (1) Implement connection pooling (PgBouncer). (2) Move to Supabase Pro tier. (3) Implement request queuing/backpressure on API routes.

**Fal.ai image generation API rate limits:**
- Current capacity: Unknown (depends on plan); likely 10-30 req/s
- Limit: If multiple users generate ads simultaneously, requests may queue or fail
- Scaling path: (1) Implement queue/backoff strategy for Fal requests. (2) Cache generated images keyed by prompt + style. (3) Negotiate higher rate limit with Fal.

**AI model token usage:**
- Current capacity: Claude Sonnet 4, GPT models, Google AI all have rate limits
- Limit: Daily token usage tracking in `src/lib/utils/rateLimit.js` enforces daily limit per user (default unknown)
- Scaling path: (1) Implement token budget system with tiered accounts. (2) Add model downsampling (use faster models for simple tasks). (3) Cache AI-generated content (campaign drafts, copy variations).

---

## Dependencies at Risk

**Vercel AI SDK rapid iteration:**
- Risk: `ai@^6.0.77` is a fast-moving dependency with breaking changes between major versions. Tool calling API may change.
- Impact: Future upgrades could require rewriting all tool definitions
- Migration plan: (1) Lock exact version until stable. (2) Monitor release notes. (3) Create abstraction layer (`src/lib/ai/core/toolAdapter.js`) to reduce surface area of AI SDK changes.

**Canvas library native binary dependency:**
- Risk: `canvas@^3.2.1` requires native compilation; can fail on deployment or in CI
- Impact: Build failures on Vercel; image processing features become unavailable
- Migration plan: (1) Consider serverless alternatives (AWS Lambda with pre-compiled layers). (2) Or use Cloudinary/imgix for image processing instead of local Canvas.

**Supabase SSR package:**
- Risk: `@supabase/ssr@^0.7.0` is relatively new for Next.js 15 App Router integration
- Impact: Auth token refresh may fail; users get logged out unexpectedly
- Migration plan: (1) Test auth flow in production regularly. (2) Have fallback to web OAuth if SSR token refresh breaks. (3) Monitor Supabase releases for stability updates.

---

## Missing Critical Features

**No structured logging/observability:**
- Problem: Errors logged to console; no centralized logging service or error tracking
- Blocks: (1) Debugging production issues (don't know which user, which step failed). (2) Performance monitoring (don't know which operations are slow). (3) Audit trail for financial operations (budgets, approvals).
- Fix approach: Integrate Sentry (or similar) for error tracking. Implement structured logging with context (user_id, conversation_id, intent, step). Log key milestones in campaign creation flow.

**No automated backup/disaster recovery:**
- Problem: Supabase RLS + row-level data. If data corrupted, limited recovery options.
- Blocks: Ability to recover user campaigns if database issues occur
- Fix approach: (1) Enable Supabase automated backups (Supabase Pro feature). (2) Implement manual backup export for critical tables. (3) Write recovery runbook.

**No rate limiting on external APIs:**
- Problem: Multiple API routes call Fal, Firecrawl, Exa without request deduplication or caching
- Blocks: Can burn through API quotas unexpectedly
- Fix approach: (1) Add Redis caching for API responses (keyed by input). (2) Implement rate limiter per external service. (3) Monitor API usage and alert on threshold.

**No user-facing error recovery UI:**
- Problem: When tools fail (vision model, image generation, etc.), user sees generic error; no retry button or fallback option
- Blocks: User experience degradation; user doesn't know if they should retry or try a different approach
- Fix approach: (1) Add explicit retry UI for transient failures. (2) Suggest alternatives (e.g., "Try uploading a clearer product image"). (3) Show detailed error logs for troubleshooting.

---

## Test Coverage Gaps

**AI tool execution flows:**
- What's not tested: Tool parameters, return values, edge cases (empty input, null values, malformed responses)
- Files: `src/lib/ai/tools/*`
- Risk: Tool returns wrong schema → UI crashes or shows corrupted data
- Priority: **High** — tools are business-critical

**API route error handling:**
- What's not tested: 4xx, 5xx error paths, missing auth, invalid payloads, database failures
- Files: `src/app/api/**/*.js`
- Risk: Unhandled errors expose internal details or fail silently
- Priority: **High** — impacts all user operations

**Campaign creation state transitions:**
- What's not tested: Funnel state machine: budget → audience → images → draft
- Files: `src/lib/ads/business/funnelStateMachine.js`, `src/app/api/chat/stream/route.js`
- Risk: Invalid state transitions allow users to skip steps or proceed with incomplete data
- Priority: **High** — core feature

**Database migrations and schema:**
- What's not tested: Migration consistency, schema changes, data migrations, RLS policies
- Files: `supabase/migrations/`
- Risk: Migrations fail on deployment or corrupt data
- Priority: **Medium** — affects reliability but less frequent

**Image processing pipeline:**
- What's not tested: Format conversions, resize operations, color analysis, text rendering
- Files: `src/lib/ads/pipeline/`, `src/lib/brand/`
- Risk: Malformed images, OOM errors, color mismatches
- Priority: **Medium** — impacts visual quality

---

*Concerns audit: 2026-03-03*
