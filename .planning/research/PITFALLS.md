# Domain Pitfalls

**Domain:** Agentic AI marketing platform (Meta ads for eCommerce SMBs)
**Researched:** 2026-03-03
**Scope:** Subsequent milestone research -- pitfalls specific to the existing codebase and planned phases

---

## Critical Pitfalls

Mistakes that cause rewrites, lost user trust, wasted ad spend, or platform bans.

---

### Pitfall 1: Meta API Version Drift and Advantage+ Migration

**What goes wrong:** Meta deprecated legacy Advantage Shopping Campaign (ASC) and Advantage App Campaign (AAC) APIs in v24.0 (October 2025). As of Q1 2026 (v25.0), creation of new ASC/AAC campaigns is prohibited across ALL API versions. The `smart_promotion_type` flags (`AUTOMATED_SHOPPING_ADS`, `SMART_APP_PROMOTION`) are dead. Campaigns now use a unified structure where Advantage+ status is determined automatically from three automation levers: budget, audience, and placement. The `existing_customer_budget_percentage` field is also deprecated alongside the ASC API. If Blot's Meta integration still uses any legacy approach, campaign creation will fail with cryptic errors.

**Why it happens:** Meta rolls out API changes with a 6-month deprecation window. The new unified structure determines `advantage_state` (`ADVANTAGE_PLUS_SALES`, `ADVANTAGE_PLUS_APP`, `ADVANTAGE_PLUS_LEADS`) from three levers rather than explicit flags. Old code "works" on pinned API versions until it suddenly does not.

**Consequences:** Campaign creation breaks entirely. Users see errors they do not understand. Trust evaporates immediately -- a user who cannot launch their first campaign will churn.

**Prevention:**
- Audit current Meta API integration against v25.0 spec immediately
- Replace any `smart_promotion_type` usage with the new lever system (`targeting_automation`, placement settings, bid strategy)
- Pin to a specific API version (v25.0) and set calendar reminders for Meta's quarterly deprecation announcements
- Build an integration health check that validates API compatibility on startup

**Detection:** Campaign creation API calls returning `OAuthException` or `GraphMethodException`. Monitoring for HTTP 400s on campaign create/update endpoints.

**Warning signs:** Any Meta API error mentioning "deprecated field" or "unsupported parameter." Campaign creation silently succeeding but the campaign not appearing in Ads Manager.

**Phase relevance:** Must be addressed before any new phase work. This is infrastructure -- if campaign creation is broken, nothing else matters.

**Confidence:** HIGH -- sourced from Meta's official deprecation notices and multiple verified reports.

---

### Pitfall 2: AI-Generated Ad Rejections from Meta's Automated Review

**What goes wrong:** Meta's ad review is now primarily AI-driven (review times dropped from 24h to under 4h). This system is more aggressive than human reviewers and flags content that previously passed. Common rejection triggers for AI-generated eCommerce ads:

1. **Text density on images** -- Meta officially removed the hard 20% rule but their algorithm still deprioritizes high-text images. Their CV system categorizes text density into OK/Low/Medium/High; anything above "Low" gets reduced reach or outright rejection.
2. **Misleading claims** -- AI copy generators produce superlatives ("best," "guaranteed," "#1") that trigger policy violations. Blot's creative batch system uses Ogilvy/Hormozi/Schwartz frameworks that emphasize urgency and pain points -- exactly the patterns Meta's review AI flags.
3. **Landing page mismatch** -- The ad promise does not match the landing page content. Meta's review system now cross-references ad creative with destination URLs.
4. **Personal attributes** -- AI-generated copy that implies knowledge of user's personal characteristics ("Struggling with your weight?" or "Are you over 50?").
5. **Before/after imagery** -- Common in beauty/health eCommerce. Meta restricts these heavily.
6. **AI disclosure requirements** -- As of February 2025, Meta auto-labels AI-generated content with watermark detection. Political/social ads require explicit AI disclosure for realistic AI humans.
7. **Special category violations** -- Financial products require the Financial Products and Services ad category since early 2025. Ads without the correct category are rejected and unpublished.

**Why it happens:** AI ad generators optimize for engagement, not compliance. The model produces copy that sounds persuasive but violates Meta's specific rules. Blot's current creative pipeline (`propose_creative_batch`) has no compliance validation layer between generation and output.

**Consequences:** Repeated rejections damage ad account health. Meta can restrict or permanently ban the account. Each rejection wastes the user's time and erodes trust in Blot as "the expert." Account restriction means ALL users on that Meta App are affected, not just the one who triggered the violation.

**Prevention:**
- Build a pre-submission compliance checker that scans copy for prohibited patterns (superlatives, personal attributes, health/finance claims, before/after language)
- Enforce text density validation on images BEFORE submission -- use a vision model to measure text coverage and reject/regenerate if above threshold
- Maintain a blocklist of phrases that trigger Meta rejections, updated quarterly from rejection data
- For the Hormozi urgency framework, constrain to time-limited offers rather than pain-point language that implies personal attributes
- Cross-reference ad copy claims with the landing page URL content (Firecrawl integration already exists)
- Auto-fix rejected ads flow (planned Phase 3) is critical -- diagnose rejection reason via API, generate compliant version, present to user

**Detection:** Monitor `ad_review_feedback` field on ad objects via Meta API. Track rejection rate per account. Alert if rejection rate exceeds 10%.

**Warning signs:** First rejection of a new campaign type. Rejection reason containing "personal attributes" or "misleading claims." Multiple rejections in a single creative batch.

**Phase relevance:** Phase 2 (Creative Generation) -- build compliance checking into the creative pipeline before any ad copy reaches Meta. Phase 3 (Campaign Pages) -- auto-fix rejected ads.

**Confidence:** HIGH -- sourced from Meta's 2025-2026 policy documentation and multiple ad platform compliance guides.

---

### Pitfall 3: Multi-Agent Context Loss During Handoffs

**What goes wrong:** Peer-reviewed research (arxiv 2503.13657) shows multi-agent LLM systems fail at 41-86.7% rates in production. Nearly 79% of problems originate from specification and coordination issues, not technical implementation. The MASFT taxonomy identifies 14 distinct failure modes across three categories.

For Blot's three-agent system (Planner, Agent Blot, Analyst), the critical failure modes are:

1. **Conversation resets** -- agent starts fresh, ignoring prior context from another agent
2. **Information withholding** -- upstream agent does not pass critical context downstream (e.g., Analyst detects creative fatigue but Planner does not receive the performance data that triggered the detection)
3. **Reasoning-action mismatch** -- agent reasons correctly but takes wrong action due to missing context from the handoff
4. **Stale state propagation** -- Agent A completes a task and updates state, but Agent B begins execution before receiving the update, operating on outdated information
5. **Premature termination** -- agent considers task done before downstream agent has what it needs

The current implementation compounds these risks: agent routing is client-side regex matching (`agentRouter.js`). When a user switches agents, the system prompt and tools change entirely but the model must infer context from conversation history, which may be hundreds of messages deep.

**Why it happens:** Blot's agents share a conversation but not structured state. The plan document helps but is only used by the Plan Agent. When Analyst needs to trigger a creative refresh through Planner, the handoff context is implicit in message text rather than structured. Each agent gets a different system prompt with different tool access, creating a discontinuity in understanding.

**Consequences:** Planner proposes creative concepts that ignore performance data. Agent Blot generates images that do not match the Planner's strategic direction. Analyst recommends actions based on stale campaign data. Users see conflicting recommendations between agents, destroying trust in the "expert" positioning.

**Prevention:**
- Implement structured handoff context: when switching agents, pass a handoff object with explicit fields (`trigger_reason`, `relevant_data`, `expected_outcome`, `constraints`) that gets injected into the receiving agent's system prompt
- The plan document should be the canonical shared state for ALL agents, not just Plan Agent. Analyst writes performance summaries to the plan. Agent Blot reads creative direction from the plan. Every agent reads from and writes to it
- For creative refresh handoffs specifically: Analyst writes performance summary + failure signals to plan document as a structured `refresh_trigger` object. Planner reads it as structured input rather than inferring from chat history
- Limit conversation history sent to models -- use the plan document as the canonical context rather than replaying hundreds of messages
- Use `prepareStep` in Vercel AI SDK 6 to compress/filter context before each agent step

**Detection:** Track agent switch frequency per conversation. If a user switches back and forth more than 3 times in quick succession, the agents are likely giving conflicting or incomplete responses. Log the size of context sent to each agent call versus available context window.

**Warning signs:** User messages like "I already told the other agent that" or "why are you asking me this again?" Agent generating output that contradicts what a previous agent recommended in the same conversation.

**Phase relevance:** Phase 3 (Campaign Pages + Connected Chat) -- this is where the coordinated Analyst-to-Planner-to-Agent handoff for creative refresh happens. Must be designed correctly from the start.

**Confidence:** HIGH -- sourced from peer-reviewed research (arxiv 2503.13657), production failure analysis from Maxim.ai, and Anthropic's multi-agent engineering blog.

---

### Pitfall 4: Image Generation Inconsistency and Product Misrepresentation

**What goes wrong:** AI image generation for eCommerce ads fails in predictable ways:

1. **Product misrepresentation** -- colors do not match actual products, textures look unrealistic, logos appear incorrectly, proportions are wrong. A user's blue handbag becomes teal. A small ring looks oversized. This is not a minor visual issue -- it leads to customer complaints and returns when the product does not match the ad.
2. **Lighting inconsistency across a batch** -- even with identical prompts, generative models introduce subtle differences. One product gets warm lighting, another gets cool gray. A campaign with 3-5 ad variations looks like it came from 3-5 different brands.
3. **Text rendering failures** -- AI models still struggle with text in images. Overlaid text becomes garbled, misspelled, or unreadable. Recraft v3 is better at text than Flux, but neither is reliable for body copy or complex typography.
4. **Brand drift** -- generated images gradually diverge from the brand's visual identity. Color palette shifts, style becomes inconsistent across generations.
5. **Prompt overloading** -- prompts exceeding ~100 words create confusion in the model. Conflicting instructions (e.g., "photorealistic portrait" combined with "watercolor style") produce incoherent results. Blot's prompt improvement pipeline must enforce structure, not just expand.

**Why it happens:** Blot routes to different Fal.ai models (Recraft v3 for design/text, Flux Pro for photorealistic). Each model has different strengths and failure modes. Each generation is independent -- there is no "session" that maintains consistency across a batch. The current `propose_image_request` tool passes a single image request with no reference to other images in the same batch.

**Consequences:** Users see their product misrepresented and lose trust immediately. Inconsistent ad creative makes the brand look unprofessional. Text rendering failures waste the user's time and Fal.ai credits. Worst case: an ad with a misrepresented product goes live and leads to customer complaints, returns, or brand damage.

**Prevention:**
- Use reference images (style anchoring): feed an existing product photo as a visual anchor to maintain lighting, composition, and color palette across a batch
- Route text-heavy creatives exclusively to Recraft v3; route photorealistic scenes to Flux Pro. Never mix models within a single campaign batch
- Implement a vision model validation step after generation: compare generated image to source product photo for color accuracy, proportion, and brand element presence
- Structure prompts in layers: subject first, then setting, then style. Keep under 80 words. Never include conflicting style instructions
- For text overlays: generate the image WITHOUT text, then composite text programmatically using deterministic rendering. This avoids text rendering failures entirely and aligns with the "deterministic over AI" constraint
- Seed reuse within a batch: use the same seed across variations to maintain baseline consistency, varying only the specific element being tested (e.g., background, angle)

**Detection:** Build a post-generation checklist run via vision model: (1) Does the product color match the source? (2) Is text legible? (3) Is lighting consistent with other images in the batch? (4) Are brand colors present? Run this before presenting to user.

**Warning signs:** User clicking "regenerate" more than twice on the same image request. Generated image dimensions not matching requested aspect ratio. Any text in a generated image that contains spelling errors.

**Phase relevance:** Phase 2 (Collaborative Creative Generation) -- the entire image pipeline must be designed with these constraints from day one.

**Confidence:** HIGH -- sourced from AI image generation model comparisons, eCommerce-specific failure mode documentation, Fal.ai/Flux prompt guides, and Typeface brand consistency research.

---

### Pitfall 5: Silent Budget Waste Through Meta's Learning Phase

**What goes wrong:** Meta's algorithm needs approximately 50 conversion events per ad set per week to exit the "learning phase." During learning phase, delivery is unstable, costs are higher, and performance data is unreliable. For SMBs with small budgets ($10-50/day), this creates several traps:

1. **Never exiting learning phase** -- at $10/day with a $20 CPA, that is 0.5 conversions/day = 3.5/week. The ad set NEVER gets enough data to optimize. The budget bleeds indefinitely with poor results.
2. **Budget changes resetting learning** -- Meta limits budget adjustments to 4 per hour per ad set. Even allowed changes can reset the learning phase if the change is too large (>20% in one go). Automated optimization that adjusts budgets actually makes things worse.
3. **Over-targeting existing customers** -- Up to 30% of ad impressions can go to existing customers when using broad targeting, wasting budget and distorting acquisition metrics.
4. **Creative fatigue going unnoticed** -- CTR drops gradually. CPM rises slowly. By the time it is obvious, the budget has been bleeding for weeks.
5. **Attribution window confusion** -- Meta removed the 1-day click/1-day view attribution window option in January 2026. This affects how conversions are counted and can make campaigns appear to underperform if the attribution window does not match the sales cycle.

**Why it happens:** Blot's playbook system correctly computes budget tiers and campaign structure. But `proposePlanDocument.js` does not model the learning phase timeline or warn users about insufficient conversion volume. The budget adequacy check (`getBudgetAdequacySuggestion`) validates against Meta minimums but does not project conversion volume against learning phase requirements.

**Consequences:** User's first campaign burns through budget with poor results. They blame Blot, not Meta's algorithm. "I spent $300 and got 2 sales" is a churn-inducing first experience.

**Prevention:**
- Calculate estimated daily conversions at the user's budget level using industry CPA benchmarks. Warn if below learning phase threshold: "At $15/day, your campaign may take 3-4 weeks to optimize. At $30/day, expect results within 1-2 weeks."
- Enforce budget change guardrails in the Analyst agent: never suggest adjusting budget by more than 20% in a single change. Queue larger changes across multiple days
- Build learning phase awareness into Analyst recommendations -- never suggest budget changes during active learning phase
- For low-budget campaigns, consolidate into a single ad set (already happening via Advantage+) to concentrate conversion signals
- Set user expectations upfront in the plan document: "Days 1-7 are the learning period. Meta is testing who responds to your ads. Resist the urge to change anything. I'll monitor and tell you when it's safe to adjust."
- Store expected CPA range in plan document so Analyst can compare actual vs. expected

**Detection:** Query ad set `effective_status` for `LEARNING` state via Meta API. Track days in learning phase per ad set. Alert if an ad set has been in learning for >14 days with insufficient conversions.

**Warning signs:** Ad set showing `LEARNING_LIMITED` status. Cost per result 2-3x higher than projected. User message expressing frustration about results within the first week.

**Phase relevance:** Phase 1 (Simplified Intake) -- budget adequacy messaging and timeline expectations in plan document. Phase 3 (Campaign Pages) -- Analyst monitoring of learning phase state and gating optimization recommendations.

**Confidence:** HIGH -- sourced from Meta Marketing API documentation, budget optimization analysis, and attribution window change reports.

---

## Moderate Pitfalls

---

### Pitfall 6: Plan Document Becomes Stale Context

**What goes wrong:** The plan document is designed to be a "living document" updated throughout the campaign lifecycle. But two problems emerge:

1. **Meta desync** -- When the plan is loaded into the AI's context for campaign page chat, stale plan data leads to bad recommendations. The plan says "budget: $20/day" but the user changed it to $40/day via Ads Manager directly. The plan says "audience: cold" but the Analyst detected warm audience behavior. Users WILL edit campaign settings in Ads Manager directly -- they do not always go through Blot.

2. **Context bloat** -- As the plan accumulates updates (performance data, creative refreshes, optimization history), it grows beyond what is useful. A plan that started at 2KB of JSON becomes 15KB, consuming significant context window space. The current `proposePlanDocument.js` generates plan_data with 20+ fields including nested objects for ad_sets, creative_direction, hook_strategy, ad_copy, success_metrics, decision_framework, and section_context. This is already substantial at creation time, before any lifecycle updates.

**Why it happens:** The plan document lives in Supabase `campaign_plans` table and is loaded into the system prompt or conversation context. There is no mechanism to sync Meta's actual campaign state back into the plan. No mechanism to summarize or compress the plan for context injection.

**Prevention:**
- Sync plan document with Meta campaign state on every campaign page load: pull current budget, targeting, ad status from Meta API and update plan fields that have changed
- Version the plan document: maintain a `plan_versions` array of timestamped snapshots rather than overwriting. Most recent version is the canonical one
- Implement plan summarization: when loading plan into AI context, generate a compressed version (current state + recent changes only) rather than the full document with all historical data
- Add a `last_synced_at` timestamp and show a warning badge if plan has not synced with Meta in >24 hours
- Distinguish between "plan as designed" (user's intent) and "campaign as running" (Meta's reality). Show discrepancies explicitly

**Detection:** Compare plan document values against Meta API values on each campaign page load. Flag discrepancies visually so the user sees "Plan says $20/day, Meta shows $40/day -- sync plan?"

**Warning signs:** Analyst recommendations that contradict what the user sees in Ads Manager. Plan `updated_at` timestamp more than 48 hours old while campaign is active.

**Phase relevance:** Phase 3 (Campaign Pages + Connected Chat) -- the campaign page chat loads the plan as context. If the plan is stale, the Analyst's recommendations are based on wrong data.

**Confidence:** MEDIUM -- based on living document pattern analysis and direct examination of `proposePlanDocument.js` architecture.

---

### Pitfall 7: SSE Stream Reliability Under Real-World Conditions

**What goes wrong:** Blot's chat uses SSE for streaming AI responses, tool results, plan documents, and approval cards. The current `parseSSEStream` in `sse.js` has no reconnection logic, no message ID tracking, and no recovery mechanism. When the stream drops, the user sees a frozen UI.

Specific failure scenarios observed in the codebase:

1. **Proxy buffering** -- SSE sends chunks with no Content-Length using Transfer-Encoding. Network proxies buffer packets until the stream closes, causing the user to see nothing, then everything at once.
2. **Vercel function timeout** -- 5-minute max on Vercel Pro. A complex tool chain (plan creation + image generation + creative batch) with `maxSteps: 5` can exceed this.
3. **Partial tool results** -- If the stream drops mid-tool-result, the client receives partial JSON. The current code catches parse errors silently (`catch (_) {}` in `chat.js` line 284), leaving the user with no feedback.
4. **Race condition on plan document persistence** -- `proposePlanDocument` writes to Supabase within the tool execution, then the stream emits the `plan_document` event. If the stream drops after the DB write but before the client receives the SSE event, the plan exists but the client does not know. The `streamHandler.js` also writes `active_plan_id` to conversation metadata after the stream, creating a second race window.
5. **Optimistic message race** -- `streamHandler.js` sends the "done" event with an optimistic message (`temp-{uuid}` ID), closes the stream, then persists to DB asynchronously. If the DB write fails (line 230: `if (aiMsgError) console.error`), the client has a message that does not exist in the database. On page reload, the message disappears.

**Why it happens:** SSE is inherently fire-and-forget. The current implementation treats it as reliable delivery. The `safeEnqueue` pattern in `streamHandler.js` correctly handles client disconnects but does not handle partial delivery or failed persistence.

**Prevention:**
- Add `Last-Event-ID` support: assign monotonic IDs to each SSE event, allow client to reconnect and resume from last received ID
- Implement a client-side heartbeat: if no data received for 15 seconds, show "Reconnecting..." and attempt stream recovery
- For critical events (plan_document, pending_action, done), persist to DB FIRST, confirm success, THEN emit SSE. If DB write fails, emit an error event instead of silently logging
- Add a retry mechanism for the optimistic message persistence -- if the insert fails, retry 2-3 times before giving up
- Break long tool chains into discrete API calls rather than one mega-stream. Plan creation should be its own request with its own error handling

**Detection:** Log stream duration and event counts server-side. Alert on streams that exceed 3 minutes. Track client-side parse error rates (currently silently swallowed). Monitor DB write failure rates for assistant messages.

**Warning signs:** Users reporting "Blot froze" or "my response disappeared." Conversations with messages in the UI that do not exist in the database. Plan documents in `campaign_plans` table with no corresponding `active_plan_id` in conversation metadata.

**Phase relevance:** All phases, but especially Phase 2 (creative generation may be slow with Fal.ai calls) and Phase 3 (complex multi-tool workflows with Analyst actions).

**Confidence:** MEDIUM -- based on SSE production reliability research and direct examination of `sse.js`, `chat.js`, and `streamHandler.js`.

---

### Pitfall 8: Over-Automation Eroding User Trust and Control

**What goes wrong:** SMBs using Blot need to feel like they are working with an expert, not being processed by a machine. Research on SMB marketing automation identifies four consistent failure patterns:

1. **Too many autonomous decisions** -- Blot correctly decides campaign structure, targeting, bid strategy, etc. (the "expert agency" model). But if the user feels they have NO input on ANY of these, they feel powerless. "Why is it using broad targeting? I know my audience."
2. **Generic creative that loses brand voice** -- AI-generated copy sounds professional but interchangeable. Research shows AI ad generators "are trained on what's most statistically common, not what's most creatively effective." Every eCommerce ad starts sounding identical.
3. **Metrics without meaning** -- Showing SMBs CPM, CTR, ROAS, and CPA without translating to business terms. "Your ROAS is 2.4x" means nothing to a bakery owner. "You spent $100 and made $240 in sales" means everything.
4. **Automation hiding problems** -- If Blot auto-pauses an underperforming ad without clearly explaining why and getting approval, the user feels things are happening "behind their back." Research: "errors can scale instantly" with automation.

**Why it happens:** The "expert agency" positioning is correct -- Blot SHOULD make these decisions. But the trust gap is in explanation, not execution. The plan document's `section_context` already has explanations, but they use ad ops jargon ("Advantage+ broad," "solution_aware audiences," "break-even ROAS").

**Prevention:**
- Every automated decision needs a one-sentence "why" in business language, not ad ops jargon. "Broad targeting because Meta's algorithm finds your buyers better than manual interest targeting (7-23% better performance)" not "Advantage+ audience with targeting_automation enabled"
- Preserve human-in-the-loop absolutely. Already a non-negotiable, but extend it to ALL campaign changes in Phase 3, not just the obvious ones
- Translate all metrics to business language in Analyst responses. Show both: "CTR dropped from 2.1% to 1.3% -- your ad is getting less attention. Time for a creative refresh."
- Brand voice preservation: have the Plan Agent ask about the user's brand voice during intake ("How would you describe your brand's personality? Fun and casual? Professional? Bold?") and inject it as a constraint for creative generation
- Never auto-execute. Always propose, explain, and wait for approval. Even if the user always approves, the act of asking builds trust

**Detection:** Track approval rates. If users approve >95% of recommendations, the system is working well. If approval rate drops below 70%, recommendations are misaligned. Track time-to-approve -- long delays suggest the user does not understand or trust the recommendation.

**Warning signs:** User asking "why did you do that?" after seeing a plan decision. User manually overriding Blot's recommendation in Ads Manager directly. User engagement dropping after the first campaign (they feel the tool is too opaque).

**Phase relevance:** Phase 1 (Simplified Intake) -- plan presentation must explain decisions in business terms. Phase 3 (Campaign Pages) -- Analyst recommendations in business language.

**Confidence:** HIGH -- sourced from SMB marketing automation research and AI ad platform failure analysis.

---

### Pitfall 9: Meta API Rate Limits Breaking Batch Operations

**What goes wrong:** Meta's API rate limits use a score-based system: read calls cost 1 point, write calls cost 3 points. Development accounts have a 60-point max with a 300-second block when exceeded. Standard accounts have 9,000 points max with a 60-second cooldown. Additional constraints: budget adjustments limited to 4 per hour per ad set, spending limits modifiable only 10 times per day, real-time mutation limit of 100 requests/second per app+account combination.

Critical scenarios for Blot:
1. **Campaign push failing mid-creation** -- Creating a campaign + ad set + ad + creative requires 4+ write calls (12+ points). If the user has multiple campaigns or another process uses the same account, the budget runs out fast.
2. **Performance data pulls overwhelming quota** -- Analyst pulling detailed breakdowns (age x gender x placement) multiplies rows exponentially. An ad set with 5 age buckets and 2 genders returns 10 rows instead of 1.
3. **Creative batch pushing multiple ads** -- Pushing 3-5 ad variations means 9-15+ write points. Combined with campaign creation, that is 25+ points in rapid succession.
4. **Development account ceiling** -- 60 points is trivially exhausted during testing. A single campaign creation + performance pull + creative batch push could consume 30+ points.

**Why it happens:** Rate limits are invisible until exceeded. The API returns cryptic errors. Development-tier accounts have severely constrained limits that do not surface during light testing but fail during realistic usage.

**Prevention:**
- Implement a rate limit tracker: count API points consumed per minute per ad account, throttle when approaching 70% capacity
- Use Meta's Batch API to consolidate multiple operations into single requests where possible
- Use async processing for analytics queries (`async=true` parameter) to avoid timeout errors and point wastage
- Sequence campaign push operations with delays rather than firing simultaneously
- Cache performance data aggressively -- do not re-pull data that was fetched within the last 15 minutes unless the user explicitly requests a refresh
- Upgrade to Standard API access before production launch (requires app review)

**Detection:** Log all Meta API calls with point costs. Alert when 70% of budget consumed in a scoring window. Track rate limit errors (HTTP 429 or `OAuthException` with code 4 or 17).

**Warning signs:** Intermittent "unknown error" responses from Meta API. Campaign creation that sometimes works and sometimes does not. Performance data returning empty results.

**Phase relevance:** Phase 3 (Campaign Pages) -- performance analysis pulls and optimization actions will hit rate limits. Also Phase 2 when pushing creative batches to Meta.

**Confidence:** HIGH -- sourced from Meta Marketing API documentation and developer guides.

---

## Minor Pitfalls

---

### Pitfall 10: Vercel 5-Minute Function Timeout on Complex Pipelines

**What goes wrong:** Blot runs on Vercel Pro with a 5-minute max function duration. The chat stream endpoint handles AI generation, tool execution (Supabase queries, Meta API calls, potentially Fal.ai image generation), and SSE delivery -- all in one request. Current code sets `maxSteps: 5` for tool-using conversations, meaning the AI can chain up to 5 tool calls sequentially.

Fal.ai image generation alone can take 10-30 seconds per image. A batch of 4 images = 40-120 seconds. Add AI reasoning with extended thinking (5-15 seconds per step), Supabase queries (1-5 seconds), and Meta API calls (2-10 seconds), and a single chat turn can reach 50-150 seconds. With `maxSteps: 5`, multiply potential tool execution time by up to 5.

**Prevention:**
- Never generate images synchronously within the chat stream. Queue image generation as a background job, return a "generating..." status, and push results via polling or a separate notification
- Set a 3-minute soft timeout within the stream handler. If approaching the limit, emit partial results and close gracefully
- Reduce `maxSteps` from 5 to 3 for production conversations where tool chains are expected to be long
- Pre-compute deterministic fields server-side (already done in `proposePlanDocument.js`) rather than having the AI compute them in reasoning steps

**Detection:** Log stream duration per request. Alert on streams exceeding 3 minutes. Track which tool chains are the longest offenders.

**Phase relevance:** Phase 2 (image generation in chat flow) and Phase 3 (multi-tool Analyst workflows).

**Confidence:** HIGH -- based on Vercel's documented limits and analysis of current tool chain architecture.

---

### Pitfall 11: Prompt Engineering Fragility Across Model Fallbacks

**What goes wrong:** Blot uses specific prompting patterns (Ogilvy framework, Hormozi hooks, Schwartz awareness levels) in system prompts and tool descriptions. The model registry supports fallback chains across providers (Claude, GPT, Gemini). When the primary model (Claude Sonnet 4) is unavailable and the system falls back to GPT or Gemini, prompts optimized for Anthropic's model may produce different or degraded outputs.

Additionally, the current code uses Anthropic-specific features inline: `providerOptions: { anthropic: { thinking: { type: "disabled" } } }` in `chat.js`. These provider options fail silently on non-Anthropic models but may affect behavior unpredictably.

**Prevention:**
- Test all prompt templates against each model in the fallback chain, not just the primary
- Abstract model-specific features behind feature flags in the model registry rather than inline provider options
- Version system prompts: when updating a prompt, keep the previous version for rollback
- For critical outputs (campaign structure, budget math, compliance checking), use deterministic code (already the pattern) rather than AI interpretation of prompt instructions

**Detection:** Log which model was used for each conversation turn. Compare output quality (rejection rates, user regeneration requests) by model. Track fallback frequency.

**Phase relevance:** All phases. New prompts for Phase 2 (creative direction) and Phase 3 (analyst recommendations) need multi-model testing.

**Confidence:** MEDIUM -- based on multi-model system fragility patterns and analysis of current fallback architecture.

---

### Pitfall 12: Client-Side Agent Routing Creates Inconsistent Experience

**What goes wrong:** Blot's agent routing (`agentRouter.js`) uses client-side regex matching. Issues:

1. **False positives** -- "I want to analyze my product photos" matches ANALYST_PATTERNS ("analyze") but the user wants image editing (Agent Blot)
2. **False negatives** -- novel phrasings that do not match any pattern get no suggestion, leaving the user on the wrong agent
3. **No server-side validation** -- the server does not verify that the active agent is appropriate for the conversation state. A user could be mid-plan-creation with Plan Agent but switch to Agent Blot, orphaning the plan flow
4. **Overlapping patterns** -- PLAN_PATTERNS includes `/\bstrateg/` patterns that could also match analyst contexts. The first-match-wins approach in the loop means pattern ordering affects routing

**Prevention:**
- Add server-side agent validation: before processing a message, verify the active agent is appropriate for the conversation state (e.g., if there is an active plan in draft status, route plan-related messages to Plan Agent regardless of regex match)
- Augment regex with conversation context: if `active_plan_id` exists in conversation metadata and plan status is "draft," bias toward Plan Agent
- Add a "stay with current agent" bias -- require strong signal (2+ pattern matches, not just one) before suggesting a switch
- Log all agent switch suggestions and acceptance/rejection rates to tune routing accuracy

**Detection:** Track agent switch suggestion acceptance rate. If users reject >50% of suggestions, routing is too aggressive. Track conversations with >3 agent switches (indicates routing confusion).

**Phase relevance:** Phase 3 (Campaign Pages) -- with all 3 agents available in campaign page chat, routing accuracy becomes critical.

**Confidence:** MEDIUM -- based on analysis of `agentRouter.js` implementation and multi-agent UX patterns.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Phase 1: Simplified Intake | Budget too low for learning phase; user disappointed by results | Calculate estimated daily conversions at user's budget. Set timeline expectations in plan: "Days 1-7 are learning." |
| Phase 1: Simplified Intake | Plan document overwhelming SMBs with ad ops jargon | Present plan in business language. "You'll reach 5,000-12,000 people" not "Advantage+ broad targeting with targeting_automation enabled." |
| Phase 1: Simplified Intake | Users feel loss of control with only 4 questions | Plan document must explain every automated decision with a business-framed "why" |
| Phase 1: Plan trust builders | Projected outcomes miss actual performance | Wide ranges, explicit caveats: "Your first campaign is a learning investment. We'll have real data after 7 days." |
| Phase 2: Creative Generation | Image generation exceeds Vercel timeout | Queue image generation as background job; do not block the chat stream |
| Phase 2: Creative Generation | AI-generated text on images is garbled or misspelled | Generate images without text; composite text programmatically (deterministic). Route text-heavy to Recraft v3 exclusively |
| Phase 2: Creative Generation | Creative copy triggers Meta policy rejection | Pre-submission compliance checker for superlatives, personal attributes, health/finance claims, before/after language |
| Phase 2: Creative Generation | Product colors/proportions wrong in generated images | Vision model validation comparing generated image to source product photo before presenting to user |
| Phase 2: Creative Generation | Lighting inconsistency across creative batch | Use reference images and seed reuse within a batch. Never mix Fal.ai models within one campaign |
| Phase 2: Prompt improvement | Improved prompt drifts from user's intent | Show user the improved prompt before generation. Let them edit. The prompt improvement should enhance, not rewrite |
| Phase 3: Campaign Pages | Plan document stale vs. actual Meta campaign state | Sync plan with Meta API on every campaign page load; show discrepancy warnings |
| Phase 3: Campaign Pages | Analyst recommends budget change during learning phase | Query ad set `effective_status` for LEARNING state before any optimization recommendation |
| Phase 3: Creative Refresh | Context lost in Analyst-to-Planner handoff | Analyst writes structured `refresh_trigger` to plan document; Planner reads it as structured input, not chat history |
| Phase 3: Creative Refresh | Creative fatigue detection too aggressive or too passive | Require multiple signals: CTR decline >20% over 3+ days AND frequency >2.5. Suggestion, not alarm. User approval required |
| Phase 3: Auto-fix Rejected Ads | Fix generates another rejection | Maintain rejection reason taxonomy. Validate fix against specific policy violation before resubmitting. Limit auto-fix attempts to 2 |
| Phase 3: Meta API Actions | Rate limit exceeded during batch operations | Rate limit tracker per ad account. Batch API. Sequence writes with delays. Cache reads aggressively |
| All Phases: SSE Streaming | Stream drops during critical operations (plan save, campaign push) | Persist to DB before emitting SSE. Client-side heartbeat. Break long operations into discrete requests |
| All Phases: Model Fallback | Prompt produces different output on fallback model | Test prompts against all models in fallback chain. Abstract provider-specific options behind feature flags |

---

## Sources

- [Meta deprecates legacy campaign APIs for Advantage+ structure](https://ppc.land/meta-deprecates-legacy-campaign-apis-for-advantage-structure/) -- API migration details, v25.0 breaking changes
- [Meta launches unified API structure for Advantage+ campaigns](https://ppc.land/meta-launches-unified-api-structure-for-advantage-campaigns/) -- New lever-based Advantage+ system
- [Meta Ads API Deprecation Notices](https://www.dancingchicken.com/post/meta-ads-api-deprecation-notices-what-to-know) -- Deprecation timeline and version management
- [Meta Ads Attribution Window Changes 2026](https://www.dataslayer.ai/blog/meta-ads-attribution-window-removed-january-2026) -- 1-day click/view removal
- [Meta API Rate Limits vs. Scalability](https://www.adamigo.ai/blog/meta-api-rate-limits-vs-scalability) -- Score-based rate limit system, batch strategies
- [Meta Ad Policies 2025](https://favfly.com/post/meta-ad-policies) -- Policy violation categories, account health
- [Complete Guide to Meta Advertising Policies 2026](https://bir.ch/blog/what-can-you-advertise-on-meta) -- Current policy requirements, special categories
- [Meta's 2025 AI & Generative Content Policies](https://quickcreator.io/blog/meta-ai-content-policy-2025/) -- AI disclosure requirements, watermark detection
- [Why Do Multi-Agent LLM Systems Fail? (arxiv 2503.13657)](https://arxiv.org/html/2503.13657v1) -- MASFT taxonomy, 14 failure modes, 41-86.7% failure rates
- [Multi-Agent System Reliability: Failure Patterns](https://www.getmaxim.ai/articles/multi-agent-system-reliability-failure-patterns-root-causes-and-production-validation-strategies/) -- Stale state propagation, handoff latency, prevention strategies
- [Anthropic: How We Built Our Multi-Agent Research System](https://www.anthropic.com/engineering/multi-agent-research-system) -- Context engineering, agent coordination patterns
- [Google: Architecting Efficient Context-Aware Multi-Agent Framework](https://developers.googleblog.com/architecting-efficient-context-aware-multi-agent-framework-for-production/) -- Context management architecture
- [Why Your AI-Generated Ads Are Failing](https://adgpt.com/blog/why-your-ai-generated-ads-are-failing-and-what-smart-smbs-are-doing-about-it) -- SMB-specific AI ad failures, brand voice loss
- [4 Common Marketing Automation Mistakes SMBs Make](https://smallbusinesscurrents.com/2025/10/01/4-common-marketing-automation-mistakes-smbs-make-and-tips-to-avoid-them/) -- Over-automation, brand dilution, trust issues
- [SSE Production Reliability Issues](https://dev.to/miketalbot/server-sent-events-are-still-not-production-ready-after-a-decade-a-lesson-for-me-a-warning-for-you-2gie) -- Proxy buffering, reconnection problems
- [Flux 2 Prompt Guide](https://fal.ai/learn/devs/flux-2-klein-prompt-guide) -- Prompt structure, common failures, model-specific patterns
- [Recraft vs Flux: AI Image Generation 2025](https://www.toolify.ai/ai-news/recraft-vs-flux-a-deep-dive-into-ai-image-generation-in-2025-3658377) -- Model strengths/weaknesses comparison
- [AI Brand Management: Maintaining Consistency](https://www.typeface.ai/blog/ai-brand-management-how-to-maintain-brand-consistency-with-ai-image-generators) -- Brand Kit integration, style anchoring
- [Vercel AI SDK 6](https://vercel.com/blog/ai-sdk-6) -- prepareStep, agent loop control, context management
- [Meta Ads Updates 2025-2026](https://giovanniperilli.com/en/blog/meta-ads-updates-what-really-changed-in-2025-and-how-to-prepare-for-2026/) -- Advantage+ migration playbook
