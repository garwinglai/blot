# Phase Prompts — Blot Unified Plan

> Each prompt = one Claude Code session = one commit.
> Copy-paste into a fresh session. After completing, update `BLOT-PLAN.md` with a "Completed" section under that sub-phase.
> **After each phase completion:** Update `BLOT-PLAN.md` — mark progress tracker status (done/partial/blocked) and add a "Completed" section under the sub-phase with what was built, changed, or removed.
> Commit and push after each sub-phase.

---

## 1A: Campaigns Table & Migration

### What & Why

Right now, Blot has `campaign_plans` (what the AI generates) and Meta campaigns (what lives on Facebook), but no internal `campaigns` entity that ties them together. This means there's no single place to track a campaign's lifecycle from planning through live to completed. We can't show a unified campaign list, can't sync status between our DB and Meta, and can't link notifications or chat conversations to a campaign.

This migration creates the `campaigns` table — the central entity that everything else (plans, creatives, metrics, health scores, notifications) will hang off of. It also fixes a broken FK on `creative_experiments.draft_id` that references a now-deleted `campaign_drafts` table.

This is pure database work — no backend or frontend changes. Everything else in Phase 1 depends on this table existing.

```
Read BLOT-PLAN.md — it's the source of truth. Focus on Phase 1A.

Create the campaigns table and fix broken FKs. This is the foundation for the entire platform rebuild.

1. Create Supabase migration for `campaigns` table:
   - id UUID PK, user_id UUID FK auth.users, name TEXT NOT NULL
   - status TEXT CHECK IN ('planning','draft','approved','ready','live','paused','completed','imported') DEFAULT 'planning'
   - source TEXT CHECK IN ('blot','imported') DEFAULT 'blot'
   - meta_campaign_id TEXT (nullable), product_id UUID (nullable)
   - created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
   - RLS: users see own campaigns only

2. Add campaign_entity_id UUID column to campaign_plans (nullable FK to campaigns.id)

3. Create data migration: for each existing campaign_plans row, create a campaigns row and set campaign_entity_id

4. Fix creative_experiments.draft_id: drop the column or add migration to rename to plan_id FK if not already done. Check supabase/migrations/ for existing fixes.

Read these files first:
- supabase/migrations/ (list all to understand existing schema)
- src/app/api/plans/ (understand plan API structure)

Only do the migration. No backend or frontend changes. After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 1A: campaigns table migration"
```

### Testing

**Claude Code — run these checks:**
1. Apply migration locally: `npx supabase db reset` or `npx supabase migration up` — verify no SQL errors
2. Verify the campaigns table exists: `SELECT * FROM campaigns LIMIT 0;` via Supabase SQL editor or CLI
3. Verify RLS: query campaigns as an anonymous role — should return 0 rows
4. Verify FK: insert a campaign_plans row with a random UUID for campaign_entity_id — should fail (FK constraint)
5. Verify data migration: if there are existing campaign_plans rows, check that campaigns rows were created and campaign_entity_id was set
6. Verify creative_experiments.draft_id column is dropped (or renamed to plan_id)
7. Run `npm run build` — no build errors

**Frontend (manual):**
1. Start dev server (`npm run dev`), confirm the app loads without errors
2. Open Supabase dashboard → Table Editor → verify `campaigns` table exists with correct columns
3. If you have existing plan data, verify campaigns rows were backfilled

---

## 1B: Backend — Plan ↔ Campaign Sync

### What & Why

Phase 1A created the `campaigns` table, but nothing writes to it yet. When a user creates a campaign plan in chat, the `proposePlanDocument` tool creates a `campaign_plans` row — but no `campaigns` row. When a plan is approved or pushed, only `campaign_plans.status` changes — the campaigns table stays empty.

This phase wires the plan lifecycle to campaigns: creating a plan creates a campaign, approving a plan updates the campaign status, pushing a plan marks it live. It also creates the `/api/campaigns` endpoint that the frontend will use to list campaigns, and updates the daily cron to import Meta campaigns that exist on Facebook but not in our DB.

After this phase, every plan has a corresponding campaign entity, and we have a single API to query all campaigns (both Blot-created and imported from Meta).

```
Read BLOT-PLAN.md — focus on Phase 1B. Phase 1A (campaigns table) must be complete.

Wire plan lifecycle to campaign entity.

1. Update proposePlanDocument (src/lib/ai/tools/proposePlanDocument.js): after creating campaign_plans row, also create a campaigns row (status: planning, name from plan). Set campaign_entity_id on the plan.

2. Update plan PATCH route (src/app/api/plans/[id]/route.js): when plan status changes, sync campaigns.status (draft→draft, approved→approved)

3. Update approve route (src/app/api/plans/[id]/approve/route.js): set campaigns.status = 'approved'

4. Update push route (src/app/api/plans/[id]/push/route.js): set campaigns.status = 'live' (Meta push wiring comes in Phase 2A)

5. Create GET /api/campaigns route: returns campaigns from DB for current user, joined with campaign_health_scores for health badge

6. Update processUser.js (daily cron): when syncing Meta campaigns, check if meta_campaign_id exists in campaigns table. If not, create row with source: 'imported'.

Read the existing plan API routes and proposePlanDocument tool first. Follow existing patterns.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 1B: plan-campaign sync wiring"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify `/api/campaigns` route file exists and exports GET handler
3. Grep for `campaigns` insert in proposePlanDocument.js — confirm it creates a campaigns row
4. Grep for `campaigns` update in approve/route.js and push/route.js — confirm status sync
5. Read processUser.js — confirm imported campaign creation logic is present
6. Verify the GET /api/campaigns route joins with campaign_health_scores

**Frontend (manual):**
1. Start dev server, open chat, create a new campaign plan (go through intake: pick a product, set budget, etc.)
2. After plan generates, check Supabase Table Editor: a new row should appear in both `campaign_plans` AND `campaigns`
3. Approve the plan — check that `campaigns.status` changed to 'approved'
4. Hit `GET /api/campaigns` in browser or curl — should return your campaigns with health data
5. If you have a Meta integration connected, trigger the cron (or call processUser manually) and verify imported campaigns appear

---

## 1C: Sidebar Restructure

### What & Why

The current sidebar has: Campaigns, Assets (which includes a Products tab inside it), Canvas, BrandKit, and Settings. This is confusing — Products are buried inside Assets, and Canvas (the image editor) takes up prime sidebar real estate when most users won't use it until they're deep in creative review.

This restructures the sidebar to match user priorities: Campaigns first (the core workflow), then Products (what you're advertising), Assets (brand images), BrandKit (colors/fonts/logos), and Settings. Canvas gets removed from the sidebar (the component stays — it'll be used inside creative review later). Products gets promoted from a tab inside Assets to its own top-level panel.

```
Read BLOT-PLAN.md — focus on Phase 1C.

Restructure sidebar: Campaigns, Products, Assets, BrandKit, Settings. Remove Canvas from sidebar.

1. Read current sidebar: src/components/features/platform/AppSidebar/AppSidebar.jsx

2. Update MENU_ITEMS: Campaigns (top), Products (new), Assets, BrandKit, divider, Settings. Remove Canvas.

3. Extract ProductManagementPanel from HomeAssetsPanel into its own panel:
   - Create src/components/features/platform/panels/ProductsPanel.jsx (wrapper that renders ProductManagementPanel)
   - HomeAssetsPanel no longer needs the products tab

4. Update WorkspaceContext (src/contexts/WorkspaceContext.jsx): VALID_PANELS becomes ['campaigns','products','assets','brandkit','settings','plan']

5. Update ContextPanel (src/components/features/platform/ContextPanel.jsx): add ProductsPanel dynamic import, remove Canvas from panel routing

6. Remove PlanThumbnail from wherever it's rendered above ChatInput. Search for PlanThumbnail imports in chat components.

7. Keep the CanvasEditor component itself (don't delete it) — it'll be used contextually in the creative review flow later. Just remove it from the sidebar.

Read all files in src/components/features/platform/ before starting.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 1C: sidebar restructure — products promoted, canvas removed"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Grep for 'canvas' in AppSidebar.jsx — should NOT appear in MENU_ITEMS
3. Grep for 'products' in VALID_PANELS in WorkspaceContext — should be present
4. Verify ProductsPanel.jsx exists and imports ProductManagementPanel
5. Verify ContextPanel.jsx has dynamic import for ProductsPanel
6. Grep for PlanThumbnail imports in chat components — should be removed
7. Verify CanvasEditor component files still exist (not deleted, just unlinked from sidebar)

**Frontend (manual):**
1. Start dev server, log in — sidebar should show: Campaigns, Products, Assets, BrandKit, [divider], Settings
2. Canvas should NOT appear in sidebar
3. Click "Products" — should open ProductsPanel showing your products
4. Click "Assets" — should show assets WITHOUT a products tab inside it
5. Click each sidebar item — all panels should open and close correctly
6. Chat input area — PlanThumbnail should NOT appear above it
7. Check URL updates: clicking Products should set `?panel=products`

---

## 1D: Campaign Link Cards in Chat

### What & Why

Currently when Blot creates a plan in chat, it shows a `PlanThumbnail` — a small preview of the plan document. But now that we have campaigns as first-class entities (from 1A/1B), we want to show a **campaign link card** instead: the campaign name, its status, and a button to open it in the campaign panel.

This connects the chat experience to the campaign panel. Instead of the plan being a dead-end document in chat, users see a card that says "Campaign: Summer Sale, Status: Planning, Open Campaign" — and clicking it opens the campaigns panel with that specific campaign selected.

This also switches the CampaignsPanel from fetching directly from Meta's API to fetching from our own `/api/campaigns` endpoint (created in 1B), which is faster and includes both Blot-created and imported campaigns.

```
Read BLOT-PLAN.md — focus on Phase 1D. Phases 1A-1C should be complete.

When Blot creates a plan, show a campaign link card in chat instead of PlanThumbnail.

1. Create CampaignLinkCard component (src/components/features/chat/CampaignLinkCard/):
   - Shows: campaign name, status badge (colored chip), "Open Campaign →" button
   - On click: calls openPanel('campaigns', { campaignId })
   - Styled like existing ApprovalCard (bordered card, subtle, not flashy)

2. Update proposePlanDocument tool: include campaign_entity_id in the tool result metadata

3. Update streamHandler.js: when plan_document event is emitted, also emit campaign_entity_id

4. Update ChatMessage rendering: detect campaign link card metadata, render CampaignLinkCard

5. Update CampaignsPanel to fetch from /api/campaigns (our DB) instead of fetching from Meta API directly. Enrich with health data.

Read: src/components/features/chat/ChatMessage/, src/components/features/chat/SeeCampaignCard/ (similar pattern), src/app/api/chat/stream/streamHandler.js

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 1D: campaign link cards in chat"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify CampaignLinkCard component exists with correct folder structure
3. Grep for `campaign_entity_id` in proposePlanDocument.js — confirm it's in tool result
4. Grep for `campaign_entity_id` in streamHandler.js — confirm it's emitted with plan_document event
5. Read CampaignsPanel — confirm it fetches from `/api/campaigns`, NOT from Meta API directly
6. Verify CampaignLinkCard calls `openPanel('campaigns', ...)` on click

**Frontend (manual):**
1. Start dev server, create a new campaign plan in chat
2. After plan generates, a **CampaignLinkCard** should appear in the chat (not PlanThumbnail)
3. Card should show: campaign name, status badge ("Planning"), "Open Campaign" button
4. Click "Open Campaign" — campaigns panel should open with that campaign selected
5. Open sidebar Campaigns — should show your campaigns list fetched from DB (not Meta)
6. Check that the card styling matches ApprovalCard style (bordered, subtle)

---

## 1E: Notification Navigation

### What & Why

Currently, clicking a notification in the bell dropdown marks it as read and... that's it. The user has to manually navigate to the relevant campaign. This is a broken trigger in the Hook Model — the notification creates curiosity ("Day 7 checkpoint: see results") but doesn't deliver the payoff.

This phase makes notification clicks create a focused conversation: a new chat thread with the campaign context pre-loaded, and the campaign panel open. The user clicks a notification and instantly lands in a conversation where Blot already knows which campaign they're asking about, with the campaign data visible in the side panel.

Also adds a pulse animation to the bell when there are unread notifications — a subtle visual trigger that draws the eye.

```
Read BLOT-PLAN.md — focus on Phase 1E.

Redesign notification click to create focused conversations.

1. Migration: add conversation_id column (UUID nullable) to notifications table

2. Update NotificationBell component (src/components/features/platform/NotificationBell/):
   - Add pulse animation: CSS keyframes that runs for 5-10 seconds on mount when unread count > 0
   - On notification click with campaign_id: create new conversation (POST /api/conversations with metadata.campaign_id and metadata.notification_context), navigate to it, open campaign panel with that campaign

3. Update notification creation (src/services/analysis/createNotifications.js): always include campaign_id when available (should already be done for most)

Read: src/components/features/platform/NotificationBell/, src/services/analysis/createNotifications.js, src/hooks/chat/useConversations.js (for conversation creation pattern)

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 1E: notification navigation — focused conversations"
```

### Testing

**Claude Code — run these checks:**
1. Apply migration — verify conversation_id column added to notifications table
2. `npm run build` — no build errors
3. Read NotificationBell.jsx — confirm pulse animation CSS exists (keyframes)
4. Read NotificationBell.jsx — confirm click handler creates conversation and opens campaign panel
5. Read createNotifications.js — confirm campaign_id is included in notification inserts

**Frontend (manual):**
1. Start dev server. If you have notifications, the bell should pulse briefly when the page loads (if unread > 0)
2. Click a notification that has a campaign_id — a new conversation should be created and navigated to
3. The campaign panel should open showing that campaign's details
4. The new conversation should have campaign context in its metadata (visible in Supabase conversations table)
5. If no notifications exist, manually insert a test notification in Supabase with a campaign_id and test the click flow

---

## 2A: Push Endpoint — Create Campaign on Meta

### What & Why

This is the most critical gap in the entire platform. Right now, when a user approves a plan and clicks "Push to Meta," the push route (`/api/plans/[id]/push`) just updates the plan status to "pushed" — it does NOT actually create anything on Meta. The `createCampaign()`, `createAdSet()`, `createAd()`, `createCreative()` functions all exist in the Meta service layer but are never called.

This means Blot currently can't execute campaigns. It can plan, strategize, and generate creatives, but the actual "push live" button is a no-op. This phase wires the push endpoint to actually create campaigns, ad sets, creatives, and ads on Meta via the Marketing API. It also stores the Meta IDs back in our DB so we can track and sync them later.

After this phase, Blot can actually launch ads on Meta. This is the single biggest unlock for the product.

```
Read BLOT-PLAN.md — focus on Phase 2A. Phase 1 must be complete.

This is the CRITICAL blocker. Wire the push endpoint to actually create campaigns on Meta.

1. Read the existing push route: src/app/api/plans/[id]/push/route.js
2. Read the Meta service layer: src/services/meta/campaigns/write.js, src/services/meta/adsets/write.js, src/services/meta/ads/write.js
3. Read objectiveMapping.js for toPlatformObjective()

4. Migration: add meta_ad_id TEXT column to generated_ads

5. Rewrite push route after pre-launch checks pass:
   a. Fetch plan's campaign entity (campaigns table) and creative_experiments + generated_ads
   b. createCampaign(accessToken, adAccountId, { name, objective: toPlatformObjective(plan.objective), status: 'PAUSED', dailyBudget or lifetimeBudget })
   c. For each ad_set in plan_data.ad_sets: createAdSet(accessToken, adAccountId, { name, campaignId, targeting: { geo_locations: plan geo }, optimizationGoal, billingEvent: 'IMPRESSIONS', dailyBudget })
   d. For each generated_ad: createCreative(accessToken, adAccountId, { name, objectStorySpec: { link_data: { image_url, message: primary_text, name: headline, call_to_action: { type: CTA, value: { link: url_with_utms } } } } }), then createAd(accessToken, adAccountId, { name, adsetId, creativeId, status: 'ACTIVE' })
   e. Set UTMs on link URLs: utm_source=meta, utm_medium=paid, utm_campaign={name}, utm_content={angle}
   f. Update campaign to ACTIVE
   g. Store meta_campaign_id on campaigns table
   h. Store meta_ad_id on each generated_ad
   i. Update campaigns.status = 'live', campaign_plans.status = 'pushed'
   j. Set launch_date, next_checkpoint_day, add audit entry

CRITICAL: Test with Meta test ad account only. Do not push to real accounts without manual verification.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 2A: wire push endpoint to Meta API"
```

### Testing

**Claude Code — run these checks:**
1. Apply migration — verify meta_ad_id column on generated_ads
2. `npm run build` — no build errors
3. Read push route — verify it calls createCampaign, createAdSet, createCreative, createAd in sequence
4. Verify UTM params are set on link URLs (grep for utm_source, utm_medium, utm_campaign)
5. Verify meta_campaign_id is stored on campaigns table after push
6. Verify meta_ad_id is stored on each generated_ad after push
7. Verify campaigns.status is updated to 'live' and campaign_plans.status to 'pushed'
8. Verify error handling: if Meta API fails mid-push, partial state is handled (no orphaned campaigns)

**Frontend (manual):**
1. Connect a Meta **test** ad account in Settings
2. Create a campaign plan through the full intake flow
3. Approve the plan, generate creatives
4. Click "Push to Meta"
5. Check Meta Ads Manager (test account) — campaign should appear with correct name, objective, budget
6. Check ad sets — should match plan structure (targeting, budget splits)
7. Check ads — should have correct creative (image, headline, primary text, CTA)
8. Check Supabase: campaigns.meta_campaign_id should be populated, generated_ads.meta_ad_id should be set
9. Campaign status should be 'live' in our DB

---

## 2B: Token Refresh & Campaign Sync

### What & Why

Meta long-lived tokens expire after 60 days. Right now, there's no token refresh — tokens will silently expire and the daily cron will start failing for affected users with no warning. Users would need to manually reconnect Meta in settings, and they wouldn't even know to do so.

This phase adds proactive token refresh (refresh when < 7 days from expiry) and graceful failure handling (notify user if refresh fails). It also adds campaign status sync: the daily cron will compare Meta's campaign statuses with our DB and update accordingly. If someone pauses a campaign directly in Meta Ads Manager, Blot's DB will reflect that change and notify the user.

```
Read BLOT-PLAN.md — focus on Phase 2B.

1. Implement token refresh:
   - In src/services/integrations/meta/oauth.js: add refreshLongLivedToken(currentToken) — calls Meta's token endpoint with grant_type=fb_exchange_token
   - In processUser.js: before processing user, check token_expires_at. If < 7 days from now, call refresh. Update user_integrations row.
   - If refresh fails: create notification "Meta connection expired. Please reconnect in Settings." Skip this user's processing.

2. Campaign status sync in daily cron:
   - After fetching campaigns from Meta, compare effective_status with campaigns table
   - If Meta says PAUSED but our DB says 'live': update to 'paused', create notification "Campaign paused on Meta"
   - If Meta says ACTIVE but our DB says 'paused': update to 'live', create notification "Campaign resumed"
   - If new Meta campaign not in our DB: create campaigns row with source: 'imported'

Read: src/services/integrations/meta/oauth.js, src/services/analysis/processUser.js

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 2B: token refresh and campaign status sync"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read oauth.js — verify refreshLongLivedToken function exists and calls Meta token endpoint
3. Read processUser.js — verify token expiry check happens before processing
4. Read processUser.js — verify campaign status comparison logic (Meta vs DB)
5. Verify notification creation for: expired token, campaign paused, campaign resumed
6. Verify imported campaign creation for new Meta campaigns not in DB

**Frontend (manual):**
1. Check your Meta integration in Supabase `user_integrations` — note the `token_expires_at` value
2. Temporarily set token_expires_at to 5 days from now in Supabase → trigger cron → verify token gets refreshed and new expiry is set
3. If you have active Meta campaigns, pause one in Meta Ads Manager → trigger cron → verify our DB updates to 'paused' and a notification is created
4. Check notification bell for any token/sync notifications

---

## 3A: Chat Context Injection

### What & Why

Right now, if you have the campaigns panel open showing a specific campaign, and you type "how's this campaign doing?" in chat, Blot has no idea which campaign you're looking at. The chat system doesn't know what panel is open or what data the user is viewing.

This phase makes the chat context-aware. When the campaigns panel is open with a specific campaign selected, every chat message will include that campaign's full context — plan data, health scores, diagnoses, recent decisions, product learnings, checkpoint results. Blot can then give specific, data-backed answers like "Your CPA is $42, which is 15% above your break-even of $36. The diagnosis system flagged creative fatigue — your frequency hit 3.2."

This is one of the key "Action → Variable Reward" pieces in the Hook Model: asking Blot a question about your campaign gives you an instant, insightful answer that you couldn't get from a static dashboard.

```
Read BLOT-PLAN.md — focus on Phase 3A.

Make chat aware of which campaign the user is looking at.

1. Create assembleCampaignContext() in src/services/analysis/buildCampaignContext.js:
   - Input: supabase client, campaignId
   - Fetch: campaign row, linked plan (plan_data), campaign_health_scores, diagnosis_results (pending), lifecycle_actions (pending), decision_log (last 5), product_learnings, plan_checkpoints (last 3)
   - Return: formatted text block with all data

2. Update chat stream route (src/app/api/chat/stream/route.js):
   - Accept campaignId in request body
   - If present: call assembleCampaignContext(), inject as [CAMPAIGN CONTEXT: {name}] block in system prompt (after mode-specific section)

3. Update PersistentChatPanel: when sending message, include campaignId from WorkspaceContext panelData if activePanel is 'campaigns' and a specific campaign is open

Read: src/app/api/chat/stream/route.js (look for pageContext pattern), src/components/features/platform/PersistentChatPanel/

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 3A: campaign context injection in chat"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify assembleCampaignContext function exists in buildCampaignContext.js
3. Read chat stream route — verify it accepts campaignId and calls assembleCampaignContext
4. Read PersistentChatPanel — verify it sends campaignId when campaign panel is open
5. Verify the context block format includes all data sources (plan, health, diagnoses, decisions, learnings, checkpoints)

**Frontend (manual):**
1. Start dev server, open a campaign in the campaigns panel
2. Type "how's this campaign doing?" in chat
3. Blot's response should reference specific data from that campaign (name, metrics, status) — not ask "which campaign?"
4. Close the campaign panel, ask the same question — Blot should NOT have campaign context (should ask which one or give general advice)
5. Open a different campaign, ask about performance — response should be about the newly selected campaign

---

## 3B: On-Demand Fresh Data

### What & Why

The daily cron syncs metrics from Meta once per day at 6am UTC. This means campaign data in Blot can be up to 24 hours stale. When a user opens a campaign and asks "how's it going?", they might be seeing yesterday's numbers.

This phase adds on-demand fresh data fetching. When a user opens a campaign detail view, Blot fetches the latest metrics directly from Meta's API in real-time. The chat's `analyzeAdPerformance` tool also gets upgraded to pull fresh data instead of relying on the daily snapshot.

This is important for trust — users need to believe Blot is showing them current data, especially if they just made changes to their campaign.

```
Read BLOT-PLAN.md — focus on Phase 3B.

Fetch fresh metrics from Meta when user opens campaign detail.

1. Create fetchFreshCampaignData() in src/services/analysis/fetchFreshData.js:
   - Input: accessToken, metaCampaignId
   - Call getInsightsWithBreakdowns() for last 7 days + lifetime
   - Return: { spend, impressions, clicks, conversions, roas, ctr, cpc, cpm, frequency }

2. Wire into campaign detail panel: on mount, if campaign has meta_campaign_id, call /api/campaigns/[id]/fresh endpoint that fetches from Meta
   - Create GET /api/campaigns/[id]/fresh route
   - Merge fresh Meta data with DB health data
   - Return combined object

3. Update analyzeAdPerformance tool: when called for a specific campaign, fetch fresh data instead of relying on daily metrics

Read: src/services/meta/insights.js, src/components/features/ads/AdCampaign/

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 3B: on-demand fresh campaign data"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify fetchFreshCampaignData function exists and calls getInsightsWithBreakdowns
3. Verify `/api/campaigns/[id]/fresh` route exists with GET handler
4. Read analyzeAdPerformance tool — verify it uses fresh data for specific campaigns
5. Verify the fresh endpoint merges Meta data with DB health data

**Frontend (manual):**
1. Start dev server with a connected Meta account that has active campaigns
2. Open a campaign in the campaigns panel — there should be a brief loading state while fresh data fetches
3. Metrics shown should be current (compare with Meta Ads Manager directly)
4. In chat, ask "what's my campaign's ROAS?" while viewing a campaign — response should use fresh numbers
5. Open a campaign with no meta_campaign_id (a planning-stage campaign) — should gracefully skip the fresh data fetch

---

## 3C: Meta Webhooks

### What & Why

Without webhooks, Blot only learns about Meta events once per day during the cron sync. If an ad gets rejected by Meta's review (which can happen within minutes), the user won't know until the next day. If their ad account gets restricted, same delay.

This phase creates a webhook endpoint that Meta can push events to in real-time. Critical events (ad rejection, account restrictions) will create instant notifications instead of waiting for the daily cron.

This is table stakes for a production ad management platform — you can't wait 24 hours to learn your ads were rejected.

```
Read BLOT-PLAN.md — focus on Phase 3C.

Set up Meta webhook endpoint for critical events.

1. Create src/app/api/webhooks/meta/route.js:
   - GET: verification challenge handler (return hub.challenge if hub.verify_token matches)
   - POST: verify X-Hub-Signature-256, parse payload
   - Handle 'ad_review_feedback' field: if ad rejected, create critical notification, update generated_ads status
   - Handle 'ad_account' changes: if account restricted, create critical notification

2. Add META_WEBHOOK_VERIFY_TOKEN to env vars

3. Document in BLOT-PLAN.md: steps to register webhook in Meta App Dashboard (Settings → Webhooks → Subscribe to Ad Account)

Read: Meta webhook documentation patterns, src/services/analysis/createNotifications.js

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 3C: Meta webhook endpoint"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify webhook route exists at src/app/api/webhooks/meta/route.js
3. Verify GET handler returns hub.challenge when hub.verify_token matches
4. Verify POST handler checks X-Hub-Signature-256 before processing
5. Verify ad rejection handling creates a notification
6. Verify account restriction handling creates a notification
7. Verify META_WEBHOOK_VERIFY_TOKEN is referenced (not hardcoded)

**Frontend (manual):**
1. Test the GET verification endpoint: `curl "http://localhost:3000/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=test123"` — should return "test123"
2. Test with wrong token — should return 403
3. Test POST with a mock ad rejection payload (construct a valid HMAC signature) — verify notification is created in Supabase
4. After deploying to Vercel: register the webhook URL in Meta App Dashboard and verify the subscription succeeds

---

## 3D: Email Notifications & Cron Tracker

### What & Why

Bell notifications are great when users have Blot open, but many users won't be staring at the app 24/7. When something critical happens (ad rejected, account restricted, budget exhausted), they need an email.

This also adds a cron capacity tracker — as user count grows, the daily cron that processes all users needs monitoring. If it starts taking too long, we need to know before it silently fails by timing out (Vercel has a 5-minute max duration for cron).

```
Read BLOT-PLAN.md — focus on Phase 3D.

1. Email alerts:
   - Create src/services/email/campaignAlerts.js: sendCriticalAlert(userId, { title, body, campaignName })
   - Use Resend (read src/services/email/ for existing patterns)
   - Template: clean, minimal email with alert details + "Open Blot" button
   - Wire into createNotifications.js: when type is 'critical' AND user has email_notifications_enabled, also send email

2. Migration: add email_notifications_enabled boolean to business_profiles (default true)

3. Settings UI: add toggle in settings panel (src/components/features/platform/panels/ or similar)

4. Cron capacity tracker:
   - Migration: create cron_metrics table (id, run_date DATE, users_processed INT, total_duration_ms INT, avg_per_user_ms INT, estimated_max_users INT, at_capacity_pct INT)
   - Update sync-metrics cron route: record timing, insert cron_metrics row, log warning if > 70%

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 3D: email notifications and cron capacity tracker"
```

### Testing

**Claude Code — run these checks:**
1. Apply migrations — verify email_notifications_enabled column on business_profiles, cron_metrics table created
2. `npm run build` — no build errors
3. Verify campaignAlerts.js exists and uses Resend
4. Read createNotifications.js — verify it checks email_notifications_enabled and sends email for critical notifications
5. Read sync-metrics cron route — verify it records timing and inserts cron_metrics row
6. Verify settings UI has email notification toggle

**Frontend (manual):**
1. Start dev server, go to Settings — verify "Email notifications" toggle is visible
2. Toggle it off/on — check business_profiles table that the value changes
3. Manually insert a critical notification via Supabase with your user_id — verify email is sent (check Resend dashboard or email inbox)
4. Trigger the sync-metrics cron — check cron_metrics table for a new timing row
5. Verify the email template looks clean (no broken HTML, "Open Blot" button works)

---

## 4A: New Playbooks

### What & Why

Blot's strategy engine runs on playbooks — deterministic decision logic backed by industry research. The existing 29 playbooks cover budgets, benchmarks, creatives, and objectives, but are missing key areas: how to structure testing vs scaling campaigns, how creative strategy varies by business type, when to scale or pause campaigns, and how messaging angles should shift based on audience temperature (cold/warm/hot).

These 4 new playbooks fill those gaps. They're pure logic files — no UI, no API changes. But they provide the decision framework that Phase 4B-4D will wire into plan generation and the campaign panel.

Every rule must cite its source. These are not AI opinions — they're research-backed heuristics.

```
Read BLOT-PLAN.md — focus on Phase 4A.

Create 4 new playbooks. Each must have PLAYBOOK_META (lastReviewed, nextReviewDue, sources with URLs).

1. playbooks/testingStrategyPlaybook.js
   - Export: getTestingStructure(dailyBudgetCents, budgetTier), getWinnerGraduationCriteria(), getContinuousTestingRules()
   - Budget < $100/day: single Advantage+ campaign
   - Budget $100+/day: ABO testing (15-20% budget) + CBO scaling (80-85%)
   - Winner graduation: p < 0.05, outperformance > 15%, 500+ impressions, 5+ days
   - Sources: Meta Help Center, Gradezilla ABO vs CBO 2026, Pilothouse 3-3-3

2. playbooks/creativeStrategyByBusinessType.js
   - Export: getCreativeStrategy(businessType), getRecommendedTemplates(businessType), getImageStrategy(businessType)
   - Cover: ecommerce, service_local, service_online, saas
   - Sources: Meta for Business, WordStream 2026, AdStellar, Gethookd.ai

3. playbooks/scalingDecisionPlaybook.js
   - Export: getScaleThresholds(), getPauseThresholds(), getRevertRules()
   - Scale: ROAS >= 1.5x break-even, 3+ days, healthy, learning exited, 3+ days since last
   - Pause: CPA > 200% target, 5+ days post-learning
   - Sources: Meta scaling best practices, Birch

4. playbooks/funnelMessagingPlaybook.js
   - Export: getAngleWeights(audienceTemperature), NOTE that these are defaults
   - Cold: benefit 35%, curiosity 25%, education 20%, social_proof 20%
   - Warm: social_proof 35%, case_study 25%, FOMO 20%, comparison 20%
   - Hot: urgency 30%, testimonial 30%, offer 25%, scarcity 15%
   - Sources: KlientBoost, industry convention (note: not rigorously validated)

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 4A: four new strategy playbooks"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify all 4 playbook files exist in playbooks/
3. Each file has PLAYBOOK_META with lastReviewed, nextReviewDue, sources (with URLs)
4. Import and call each exported function in a quick node script or test:
   - `getTestingStructure(5000, 'tier_1')` should return single campaign structure
   - `getTestingStructure(15000, 'tier_2')` should return ABO + CBO structure
   - `getWinnerGraduationCriteria()` should return { pValue: 0.05, outperformance: 0.15, ... }
   - `getScaleThresholds()` should return thresholds object
   - `getPauseThresholds()` should return thresholds object
   - `getAngleWeights('cold')` should return weights summing to ~100%
   - `getCreativeStrategy('ecommerce')` should return strategy object
5. Verify angle weights sum to 100% for each temperature (cold, warm, hot)

**Frontend (manual):**
No frontend changes — these are backend logic files. Testing is purely via code verification.

---

## 4B: Multi-Campaign Structure

### What & Why

Currently, every plan generates a single Advantage+ (CBO) campaign regardless of budget. This works fine for small budgets ($30-100/day), but advertisers spending $100+/day should split into a testing campaign (ABO — manual control, each ad set gets equal budget to test angles fairly) and a scaling campaign (CBO — Meta optimizes spend toward winners).

This is how agencies run ads for serious budgets: 15-20% of budget goes to testing new creatives/angles in a controlled ABO structure, and 80-85% goes to scaling proven winners in a CBO campaign. When a test winner is identified (statistically significant outperformance), it graduates to the scaling campaign.

This phase updates plan generation and the push endpoint to support this multi-campaign structure for tier_2+ budgets, while keeping the simple single-campaign approach for smaller budgets.

```
Read BLOT-PLAN.md — focus on Phase 4B. Phase 4A playbooks must exist.

Update plan generation to output testing + scaling campaign structure for tier_2+ budgets.

1. Read: src/lib/ai/tools/proposePlanDocument.js, src/lib/ads/strategy/, playbooks/testingStrategyPlaybook.js (from 4A)

2. Update proposePlanDocument: for tier_2+, plan_data.campaigns becomes array:
   - campaigns[0]: { type: "MANUAL", purpose: "creative_testing", budget_pct: 15, ad_sets: [one per angle, equal budget] }
   - campaigns[1]: { type: "ADVANTAGE_PLUS", purpose: "scaling", budget_pct: 85, ad_sets: [one broad with all creatives] }
   - For tier_0/tier_1: campaigns[0]: { type: "ADVANTAGE_PLUS", purpose: "combined" }

3. Update buildCampaignStructure() to support multi-campaign output

4. Update push endpoint (Phase 2A) to handle campaigns array — create multiple Meta campaigns from one plan

5. Update plan brief to show testing vs scaling campaign structure

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 4B: multi-campaign ABO testing + CBO scaling structure"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read proposePlanDocument — verify tier_2+ generates multi-campaign structure, tier_0/tier_1 generates single campaign
3. Verify plan_data.campaigns is an array in both cases
4. Verify push endpoint loops over campaigns array (not a single campaign object)
5. Verify budget percentages: testing = 15-20%, scaling = 80-85%
6. Check that buildCampaignStructure returns array format

**Frontend (manual):**
1. Start dev server, create a campaign plan with a **small budget** ($50/day) — plan brief should show single Advantage+ campaign
2. Create a campaign plan with a **large budget** ($150/day) — plan brief should show two campaigns: "Creative Testing" (ABO) + "Scaling" (CBO) with budget split visible
3. For the large budget plan: approve and push — check Meta Ads Manager for two separate campaigns created
4. Verify the testing campaign has ABO structure (each ad set with equal budget), scaling campaign has CBO structure

---

## 4C: Learning Feedback Loop

### What & Why

Right now, every new campaign starts from scratch — industry benchmarks, default angle weights, no memory of what worked before. But Blot already records `product_learnings` after campaigns run (winning/losing angles, actual CPA/ROAS, variance from projections).

This phase wires those learnings into new plan generation. If a user runs their second campaign for the same product, Blot should start with what worked: "Benefit hooks outperformed curiosity by 23% last time — starting with proven angles." CPA targets should come from actual historical data, not industry benchmarks. One new test angle gets added alongside the proven winners.

This is the "Investment" part of the Hook Model — every campaign makes Blot smarter for the next one. Users who run 3+ campaigns get a meaningfully better product than first-time users.

```
Read BLOT-PLAN.md — focus on Phase 4C.

Wire product learnings into new plan generation.

1. Read: src/lib/ads/business/prefillPlanFields.js, src/services/analysis/writeProductLearnings.js (understand what's stored)

2. Update prefillPlanFields.js:
   - Query product_learnings for same product_id (or matching product name)
   - If 2+ completed learnings exist:
     - Set benchmark weight: 80% actual past data, 20% industry
     - Extract winning_angles and losing_angles
     - Inject into plan: start with winning angles, exclude losers (<3 months old), add ONE new test angle
     - Set CPA target from actual historical CPA average
   - If 0-1 learnings: use current Bayesian blend (no change)

3. Surface in plan brief: "Based on your past campaigns, benefit hooks outperformed curiosity by 23%. Starting with proven angles."

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 4C: learning feedback loop"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read prefillPlanFields.js — verify it queries product_learnings
3. Verify the 80/20 weighting logic for 2+ learnings
4. Verify winning angles are injected and losing angles (<3 months) are excluded
5. Verify CPA target uses historical average when available
6. Verify the "Based on your past campaigns..." text appears in plan brief generation

**Frontend (manual):**
1. To properly test this, you need product_learnings data. Insert 2+ test rows in Supabase for a product with winning/losing angles
2. Create a new campaign plan for that product
3. Plan brief should mention past campaign performance: "Based on your past campaigns..."
4. Plan angles should prioritize the winning angles from learnings
5. CPA target should be based on historical data, not just industry benchmarks
6. At least one new test angle should be included alongside winners

---

## 4D: Scaling/Pausing Thresholds in Plan

### What & Why

Users approve a plan and push it live, but then don't know when Blot will recommend changes. "When will you scale my budget?" "When do you pause?" These rules exist in the playbooks but aren't surfaced to the user.

This phase displays concrete scaling and pausing thresholds in the plan brief, in plain language with dollar amounts: "If your cost per sale stays below $18 for 3+ days, Blot will recommend increasing your budget by 15%." "If your cost per sale exceeds $72 for 5+ days after the learning phase, Blot will recommend pausing."

This builds user trust — they know exactly what rules Blot follows, and those rules are grounded in their specific numbers (not generic percentages).

```
Read BLOT-PLAN.md — focus on Phase 4D.

Surface scaling and pausing rules in the plan brief so users know what to expect.

1. Update buildGamePlan() (src/lib/ads/business/buildGamePlan.js):
   - Add scaling_rules and pausing_rules to game_plan structure
   - Import thresholds from scalingDecisionPlaybook.js (Phase 4A)

2. Update GamePlanSection component (src/components/features/home/PlanBriefView/):
   - Display: "If ROAS > {1.5x break-even} for 3+ days → Blot recommends scaling 15%"
   - Display: "If CPA > {200% target} for 5+ days after learning → Blot recommends pausing"
   - Use plain language, dollar amounts, not percentages

3. Update budget allocation defaults in audienceStrategy.js: 70% prospecting, 30% retargeting. Adjust if retargeting pool < 1000.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 4D: scaling and pausing thresholds in plan brief"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read buildGamePlan.js — verify scaling_rules and pausing_rules are in the game_plan output
3. Read GamePlanSection — verify it renders scaling and pausing rules
4. Verify rules use dollar amounts (not percentages) — grep for "$" in the display strings
5. Read audienceStrategy.js — verify 70/30 prospecting/retargeting default

**Frontend (manual):**
1. Start dev server, create a campaign plan with a product that has a known margin
2. In the plan brief, scroll to the game plan section
3. You should see scaling rules: "If your cost per sale stays below $X for 3+ days..."
4. You should see pausing rules: "If your cost per sale exceeds $X for 5+ days..."
5. The dollar amounts should be specific to THIS plan (calculated from the product's margin and AOV), not generic
6. Verify the numbers make sense (e.g., pause threshold should be 2x the target CPA)

---

## Phases 5-8

Phases 5-8 follow the same pattern. Each sub-phase prompt is in BLOT-PLAN.md Section 3. When you reach them, write a focused prompt following the examples above:
- State the goal in one sentence
- List the files to read first
- List exactly what to build (numbered)
- End with the commit message
- **Include a "What & Why" section explaining the context**
- **Include a "Testing" section with both Claude Code checks and frontend manual tests**

Keep each session focused on ONE sub-phase.

---

## 9A: Landing Page Review & Polish

### What & Why

The landing page is the first thing potential users see. It already exists with Hero, ChatDemo, Capabilities, FAQ, HowItWorks, CTA, and Footer sections. But it needs a review pass to ensure the messaging aligns with Blot's positioning as an "AI ad strategist and operator" — not just another AI tool, but something that replaces a $3k/month agency.

This is a polish pass, not a rebuild. Fix copy, tighten messaging, verify responsive layout, check SEO basics, and ensure the CTA flow (landing → sign up → onboarding → first campaign) is smooth.

```
Read BLOT-PLAN.md — focus on Phase 9A.

Review and polish the landing page for launch.

1. Read: src/components/features/landing/LandingPage.jsx and all sub-components (Hero, ChatDemo, Capabilities, PoweredBy, FAQ, HowItWorks, CTA, Footer)

2. Review copy and messaging:
   - Value prop must align with "AI ad strategist and operator" — 10x simpler, outperforms agencies
   - Hero should clearly communicate what Blot does in one sentence
   - No AI slop (no purposeless gradients, excessive emoji, "AI shimmer")
   - Plain language, not jargon

3. CTA flow: landing → sign up → onboarding → first campaign. Verify the path is smooth.

4. Mobile responsive check: test at 375px, 768px, 1024px, 1440px widths

5. SEO basics: verify meta tags, OG image, description in layout.jsx or page metadata

6. Performance: check for large images, unnecessary JS, render-blocking resources

Follow Jobs/Rams design philosophy. Every element should earn its place. If something is decorative without function, remove it.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 9A: landing page polish for launch"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read all landing page components — flag any AI slop patterns (purposeless gradients, excessive emoji, shimmer effects)
3. Verify meta tags exist in page metadata (title, description, OG image)
4. Check image file sizes — flag any > 500KB
5. Verify the sign-up CTA links to the correct auth flow

**Frontend (manual):**
1. Open landing page at localhost:3000
2. Read the hero — does it clearly explain what Blot does in one sentence?
3. Click the main CTA — does it lead to sign up?
4. After sign up, does it redirect to onboarding?
5. Test at 375px width (mobile) — all content should be readable, no horizontal scroll
6. Test at 768px (tablet) — layout should adapt cleanly
7. Test at 1440px (desktop) — content should be centered, not stretched edge-to-edge
8. Run Lighthouse in Chrome DevTools — check performance score, flag any issues

---

## 9B: Subscription Gating

### What & Why

Right now, every authenticated user has full platform access regardless of subscription status. The only limit is the daily token cap (15k for trial, 25k for starter, 75k for pro). This means expired trial users can still use the platform for free — they just hit the token cap faster.

This phase adds proper subscription gating: expired trials redirect to an upgrade page, past-due subscriptions show a warning banner, and soft upgrade prompts appear as users approach their daily limits. It also adds a trial countdown so users know exactly how many days they have left.

This is the revenue gate. Without it, there's no business model.

```
Read BLOT-PLAN.md — focus on Phase 9B.

Add subscription gating so expired trials can't access the platform for free.

1. Read: src/middleware.js, src/hooks/billing/useSubscription.js, src/data/plans.js, src/app/api/billing/status/route.js

2. Currently: all authenticated users access all features regardless of subscription status. Only token cap enforced.

3. Add middleware check for platform routes (/home, /settings, /brand, /ads):
   - If subscription_status = 'canceled' AND trial ended: redirect to /upgrade page
   - If subscription_status = 'past_due': allow access but show banner
   - Free trial + active trial: allow access
   - Active subscription: allow access

4. Create /upgrade page: simple page showing plans, CTA to subscribe via Stripe checkout

5. Soft upgrade prompts in chat:
   - When user hits 80% of daily token cap: show subtle banner above chat input "You've used 80% of today's messages. Upgrade for more."
   - When user hits 100%: chat input disabled with "Daily limit reached. Upgrade or come back tomorrow."

6. Trial countdown: show "X days left in trial" somewhere visible (sidebar footer or top bar). Only for trialing users.

Read: src/components/features/platform/ for where to place banners/counters

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 9B: subscription gating and upgrade prompts"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read middleware.js — verify subscription check for platform routes
3. Verify /upgrade page exists with plan display and Stripe checkout CTAs
4. Verify soft upgrade prompts at 80% and 100% token usage
5. Verify trial countdown component exists and only shows for trialing users
6. Verify past-due users can still access (with banner), expired trial users get redirected

**Frontend (manual):**
1. Start dev server, log in as a user with an active subscription — full access, no banners
2. In Supabase, set your subscription_status to 'canceled' and trial end date to the past → refresh page → should redirect to /upgrade
3. On /upgrade page: verify plans are displayed with correct pricing, CTA buttons link to Stripe checkout
4. Reset to active trial → verify "X days left in trial" countdown appears in sidebar
5. Send chat messages until you approach the token cap → verify 80% banner appears
6. Hit 100% → verify chat input is disabled with upgrade message
7. Set subscription to 'past_due' → verify access is allowed but banner shows

---

## 9C: Payment Recovery & Token Validation

### What & Why

Payment failures are a top reason for churn in SaaS. When a credit card expires or a payment fails, the subscription goes to 'past_due' — but if the user doesn't see a clear prompt to fix it, they'll just stop using the product.

This phase adds persistent banners for past-due payments, trial expiry warnings (2 days before), a token pricing audit (are the daily caps actually enough for productive usage?), and a usage display showing remaining messages near the chat input.

The token audit is important: if a plan generation uses 8k tokens and a free trial only gets 15k/day, the user can generate ONE plan and have 5 messages left. That might be too tight.

```
Read BLOT-PLAN.md — focus on Phase 9C.

Handle failed payments and validate token pricing.

1. Past-due UX:
   - When subscription_status = 'past_due': show persistent banner "Payment failed. Update your payment method to keep Blot running." with button → Stripe portal
   - Read: src/hooks/billing/useSubscription.js (isPastDue flag)
   - Add banner to platform layout (src/app/(platform)/layout.jsx)

2. Trial expiry warning:
   - 2 days before trial ends: show notification + banner "Your trial ends in 2 days. Subscribe to keep your campaigns running."
   - Check trialEndsAt from useSubscription

3. Token pricing audit:
   - Trace a typical plan generation: how many tokens does proposePlanDocument use? (check token counts in chat_messages for plan-type messages)
   - Trace a simple chat message: how many tokens?
   - Calculate: can a free trial user (15k/day) generate at least 1 plan + 5 chat messages per day?
   - Calculate: can a starter user (25k/day) have a productive daily session?
   - If caps are too tight, recommend adjustments

4. Usage display: show remaining tokens near chat input (subtle, like "~12 messages remaining today")

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 9C: payment recovery UX and token validation"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify past-due banner exists in platform layout
3. Verify trial expiry warning logic (2 days before)
4. Query chat_messages table for token counts on plan-type messages — document findings
5. Calculate: 15k / avg_plan_tokens = plans per day, 15k / avg_chat_tokens = messages per day
6. Verify usage display component exists near chat input
7. Report token pricing findings with recommendation

**Frontend (manual):**
1. Set subscription to 'past_due' in Supabase → verify persistent banner appears on every platform page
2. Click "Update payment method" button → verify it opens Stripe customer portal
3. Set trial_end to 2 days from now → verify warning banner + notification appears
4. Check chat input area — remaining tokens/messages should be visible (subtle counter)
5. Send a few messages — counter should decrease
6. Review the token pricing audit recommendations — do the caps feel right for your usage?

---

## 10A: Pre-Launch Integration Verification

### What & Why

This is not a coding session — it's a verification session. Before launch, every external integration needs to work end-to-end on the **production** deployment (Vercel). One broken OAuth redirect, one missing env var, one expired API key, and the entire user experience breaks.

This is the checklist you run through on Day 10, mark everything pass/fail, fix any failures, and then ship.

```
Read BLOT-PLAN.md — focus on Phase 10A.

This is the pre-launch checklist. Run through every integration on the PRODUCTION deployment (Vercel) to verify it works end-to-end. This is NOT a coding session — it's a verification session.

For each integration, test the actual flow and report pass/fail:

1. META: Test OAuth connect, ad account selection, pixel detection, campaign push (test account), cron sync. Check App Review status.

2. STRIPE: Test checkout flow (use Stripe test mode), verify webhook fires, verify token cap enforcement (send messages until 429), test customer portal.

3. SUPABASE: Verify auth (sign up + login), check RLS (create 2 test users, verify isolation), confirm all migrations applied.

4. SHOPIFY: If supporting at launch — test OAuth, product import. If not — skip and note as post-launch.

5. FAL.AI: Test background removal on a real product image URL.

6. FIRECRAWL: Test website scrape on a real URL (e.g., a Shopify store).

7. AI MODELS: Send a test chat message. Verify Claude responds. Test fallback by temporarily using an invalid Anthropic key — verify GPT-5.2 fallback kicks in.

8. VERCEL: Verify all env vars set, cron configured, max duration 300s, production domain correct, OAuth redirects point to production (not localhost).

9. FULL USER FLOW: Sign up as a new user → complete onboarding → connect Meta → create campaign in chat → approve plan → generate creatives → push to Meta → view in campaign panel → chat "how's my campaign?" → verify notifications work.

For each check: mark PASS or FAIL in BLOT-PLAN.md Phase 10A checklist. For any FAIL, document the issue and fix before launch.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 10A: pre-launch integration verification — [X/Y passed]"
```

### Testing

**Claude Code — run these checks:**
1. Verify all env vars referenced in code exist in .env.local (or Vercel env settings)
2. Check for any hardcoded localhost URLs in OAuth callbacks or redirect URIs
3. Verify cron schedule is configured in vercel.json
4. Run `npm run build` — clean build with no warnings
5. Check Supabase migrations list — verify all are applied
6. Check for any TODO/FIXME comments in critical paths (push route, chat stream, auth)

**Frontend (manual — this is the main event):**
1. **Full user flow on production:** Sign up → onboarding → connect Meta → create campaign → approve → generate creatives → push → view in panel → chat about campaign → check notifications
2. Test each integration individually as listed in the prompt
3. For any FAIL: document the specific error, fix the code, re-test, then mark PASS
4. Goal: 100% pass rate before launch

---

## General Rules for All Sessions

1. **Read BLOT-PLAN.md first** — it has full codebase context so you don't hallucinate
2. **Read the files listed** before writing code
3. **Follow existing patterns** (SWR hooks, Supabase RLS, component folders with index.js)
4. **50-80 lines max per file** — break into sub-components
5. **No new libraries** without explicit approval
6. **No schema changes** without explicit instruction (migrations are pre-defined in each prompt)
7. **After completing**: update BLOT-PLAN.md with "Completed" subsection, commit, push
8. **If you hit a design decision**: stop and ask. Don't guess.
9. **Run all Claude Code tests** listed in the Testing section before marking the phase complete
10. **Report test results** at the end of each session — list what passed and what failed
