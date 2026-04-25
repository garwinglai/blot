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

Meta long-lived tokens expire after 60 days. Right now, there's no token refresh — tokens will silently expire and the daily cron will start failing for affected users with no warning. Users would need to manually reconnect Meta in settings, and they wouldn't even know to do so.befo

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

## 3A-3B: Chat Context Injection + Fresh Data — COMPLETED

> **Done Apr 16.** Scope expanded beyond original spec. See BLOT-PLAN.md Phase 3A/3B "Completed" sections for full details.
>
> **What was built:**
> - `assembleCampaignContext()` — unified context builder. Fetches from DB (plan, health, diagnoses, decisions, checkpoints, learnings) AND Meta API (6 parallel calls: lifetime insights, last-7d insights, campaign details with effective_status/budget/issues, ad sets with learning phase/targeting/metrics, individual ads with creative/headline/format/quality, 14-day daily insights for trend analysis)
> - Activity ratio detection: "live but no budget" campaigns flagged as MOSTLY INACTIVE
> - Dormancy detection: falls back to lifetime dateStop when daily data is empty (handles months-dormant campaigns)
> - `hasCampaignContext` flag threads through route → streamHandler → chat → buildToolsForMode to suppress data-reading tools (`analyze_ad_performance`, `list_campaigns`) when context is already injected
> - Removed legacy back button from CampaignHeader
>
> **Architecture established:** Data flows through context injection, not tools. Tools reserved for actions. See "Architecture: Unified Analysis Path" section in BLOT-PLAN.md.
>
> **Still needs (future session):** Merge campaign-bound conversation path (Path A: `conversation.metadata.campaign_id` at route.js line 148) into the same `assembleCampaignContext` system. Currently uses old `buildCampaignAnalystPrompt`.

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
8. `npm run test` — 13 vitest tests pass for signature verification + all 3 handlers

**Frontend (manual):**
1. Test the GET verification endpoint: `curl "http://localhost:3000/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=test123"` — should return "test123"
2. Test with wrong token — should return 403
3. Test POST with a mock payload — use Node to compute HMAC (macOS openssl may not work): create a test-webhook.sh script that uses `node -e "require('crypto').createHmac('sha256', SECRET).update(PAYLOAD).digest('hex')"` to sign, then curl the endpoint. Verify notification appears in bell with full body text and apricot dot. Verify clicking notification deletes it from DB. Verify dismiss X button works.
4. Test ad rejection: insert a test generated_ads row with a meta_ad_id, fire ad_review_feedback webhook, verify status changes to 'rejected' in Supabase and notification appears.
5. After deploying to Vercel: register the webhook URL in Meta App Dashboard and verify the subscription succeeds (see Phase 10A checklist).

**Completed Apr 16.** All tests pass. Migration must be applied manually in Supabase SQL Editor before ad rejection status update works.

---

## 3D: Email Notifications, Cron Tracker & Notification UX Overhaul

### What & Why

Bell notifications are great when users have Blot open, but many users won't be staring at the app 24/7. When something critical happens (ad rejected, account restricted, budget exhausted), they need an email.

This also adds a cron capacity tracker, and overhauls the notification UX: critical notifications can't be silently dismissed, every notification has actionable text, and clicking "Chat" gives Blot full context about the alert so it can provide real strategic advice.

```
Read BLOT-PLAN.md — focus on Phase 3D.

1. Email alerts:
   - src/services/email/campaignAlerts.js: sendCriticalAlert + maybeSendAlert (fire-and-forget)
   - Uses Resend, looks up email_preferences JSONB on business_profiles
   - 4 email categories: account_issues, ad_rejections, performance_alerts, action_recommendations
   - Wired into: createNotifications.js, processUser.js, webhooks/meta, evaluateCheckpoints.js

2. Settings UI: Notifications tab in /settings with 4 toggle rows (all default on)

3. Cron capacity tracker: cron_metrics table, timing in sync-metrics route, warns at 70%

4. Notification UX overhaul:
   - is_critical flag on notifications (ad rejected, account restricted, spend cap, token expired)
   - Click notification row = open chat conversation. X button = dismiss (or modal for critical).
   - Critical dismiss modal: side-by-side "I've resolved this" + "Chat about this" buttons
   - Better notification bodies: actionable text explaining what happened and what to do
   - Notification context injection: [NOTIFICATION CONTEXT] block in AI system prompt (both campaign + general paths)
   - Conversations store structured notification metadata for AI context
   - Audit log: ad rejections write to campaign plan audit log via appendAuditEntry
   - Token expiry dedup fix
   - Flat notification list (removed New/Earlier split, Clear all, pulse animation, read/unread)
   - Simplified notifications API (single query, critical guard on delete with resolve flow)
```

### Testing

**Claude Code — run these checks:**
1. Apply migrations — verify email_preferences column, cron_metrics table, is_critical column
2. `npm run build` — no build errors
3. Verify campaignAlerts.js exists with sendCriticalAlert + maybeSendAlert
4. Read createNotifications.js — verify maybeSendAlert calls after inserts
5. Read notifications/route.js — verify simplified GET, critical guard on DELETE
6. Read NotificationBell.jsx — verify flat list, critical modal, click-row-to-chat
7. Read chat/stream/route.js — verify [NOTIFICATION CONTEXT] injection in both paths

**Frontend (manual):**
1. Start dev server, go to Settings > Notifications — verify 4 toggles visible
2. Toggle off/on — check business_profiles.email_preferences updates in DB
3. Check notification bell — click row opens chat, X on hover dismisses
4. Insert a critical notification (is_critical: true) — verify X shows modal, not delete
5. Click "Chat about this" in modal — verify conversation opens with AI context
6. Click "I've resolved this" — verify notification is deleted
7. Insert non-critical notification — verify X deletes immediately
8. Trigger sync-metrics cron — check cron_metrics table for timing row
10. Send test webhook — verify email sent (check Resend dashboard)

---

## 4A: Playbooks + Campaign Lifecycle + Chat Injection

### What & Why

Blot has all the campaign data (Phase 3A/3B gave us real-time Meta metrics, ad set learning phase, activity ratios, dormancy detection). But the AI improvises strategy from training data instead of applying deterministic rules. When a user asks "should I restart this campaign?", the AI sees the numbers but doesn't know: what frequency means fatigue, when CPA is "too high", how long learning phase lasts, or that 7+ days dormant = learning reset.

This phase builds the strategic brain: playbooks with concrete thresholds, a lifecycle detection system, and a mechanism to inject the relevant playbook rules into the chat context when a campaign is open. After this, the AI doesn't guess strategy — it reads and explains deterministic verdicts.

**This is the most important phase for beating agencies — but Blot must OUTPERFORM agencies, not copy them.** Agencies are static playbooks applied uniformly. Blot's playbooks start with research-backed defaults but leverage AI structural advantages: multi-signal correlation in a single pass, zero sunk-cost bias, perfect institutional memory, and transparent reasoning with data lineage. Read the "How Blot Outperforms Agencies 10x" section in BLOT-PLAN.md for the full framework. Every playbook decision should ask: does this leverage an AI advantage, or is it just copying agency practice?

**Key principles from design discussion:**
- **Holistic detection, not single-stage waterfall.** Lifecycle detection evaluates ALL signals every time. Primary stage sets the main advice, but alerts surface secondary concerns (e.g., "in learning but frequency already approaching fatigue").
- **Research honesty.** Every threshold tagged with evidence quality: Meta documented, practitioner consensus, or configurable default. No presenting made-up numbers as fact.
- **Structure drives creative, not reverse.** Campaign structure (DCO vs ABO vs ASC) is decided before creatives exist. Blot controls the creative pipeline, so it decides structure first, then generates what's needed.
- **Recommendations, not hard locks.** Creative strategy surfaces user's own data when available. Defaults are starting points, not gospel.
- **Data collection from day one.** Tag structure_type on plans so cross-user intelligence (Phase 9A) has data to work with.

```
Read BLOT-PLAN.md — focus on Phase 4A and the full "Phase 4: Strategy Engine" section. Pay special attention to:
- "How Blot Outperforms Agencies 10x — AI-First Advantages" section
- "Budget intelligence strategy" section (budget type selection, adaptive strategy for below-recommendation budgets, kill-switch advantage)
- "Data collection for cross-user intelligence" section
- "Plan cascade re-evaluation" section (user-set vs Blot-derived values, cascade examples)
- All research backing notes (Meta documented vs practitioner consensus vs configurable)

Also read these files to understand what data is already available:
- src/services/analysis/fetchFreshData.js (what Meta data is fetched: campaign detail, ad sets with learning phase, daily trends, activity ratio, ad summaries)
- src/services/analysis/buildCampaignContext.js (how context is built + where playbook injection should go)
- playbooks/ (existing playbooks — follow the PLAYBOOK_META pattern. Key existing ones: scalingPlaybook.js, creativeFatiguePlaybook.js, testingMethodologyPlaybook.js — import/compose from these, don't duplicate)

Build 5 playbooks + chat injection mechanism + data enhancement.

1. playbooks/campaignLifecyclePlaybook.js — THE MOST CRITICAL ONE
   - Export: detectLifecycleStage(freshData), getStageRules(stage), LIFECYCLE_THRESHOLDS, recommendBudgetType(campaignContext)
   - Stages: dormant, learning, declining, scaling, optimizing
   - Detection uses a WATERFALL for primary stage but returns ALL signal evaluations:
     ```
     {
       primaryStage: "learning",
       primaryEvidence: "2 of 3 ad sets in LEARNING status",
       allSignals: {
         dormancy: { triggered: false, daysDormant: 0, activityRatio: 85 },
         learning: { triggered: true, adSetsLearning: 2, adSetsTotal: 3, learningLimited: false },
         declining: { triggered: true, frequency: 3.2, frequencyTrend: "rising", threshold: 3.0 },
         scaling: { triggered: false },
         optimizing: { triggered: false }
       },
       alerts: ["Frequency is 3.2 and rising — approaching fatigue threshold (3.0). Once learning exits, creative refresh may be needed immediately."]
     }
     ```
   - Waterfall priority (most actionable first):
     1. DORMANT: daysDormant >= 7 OR (activityRatio.pct < 30 AND campaign age > 14 days)
        - Minimum age gate (14 days) prevents false positives on young campaigns
        - "Live but no budget" pattern: activityRatio < 30% on 14+ day old campaigns = dormant even if status is ACTIVE
        - Research: Meta Help Center (2628521100959440) confirms learning resets on extended pause. "7 days" is practitioner consensus (Jon Loomer, Andrew Hubbard), NOT a Meta-documented exact threshold. Present honestly.
     2. LEARNING: any ad set has learningStatus === "LEARNING" or "LEARNING_LIMITED"
        - Research: Meta documents ~50 optimization events in 7 days to exit learning (Meta Help Center). Budget changes >20% during learning trigger reset (Meta documented).
     3. DECLINING: frequency above threshold AND rising (use frequencyRecent vs frequencyPrior from dailyTrend), OR negative spend trend with declining daily conversions/ROAS
        - Import FATIGUE_THRESHOLDS from creativeFatiguePlaybook.js — don't duplicate (>3.0 cold, >5.0 warm)
        - Use per-day ROAS from enhanced summarizeDailyTrend (see item 7 below) for consecutive declining detection
     4. SCALING: recent budget increase (spendTrendPct > +10%) AND ROAS above break-even
        - Import SCALING_RULES from scalingPlaybook.js (max +20%, 3-day cooldown)
     5. OPTIMIZING: default when none of above triggered
   - Each stage returns: { actions: [...], avoid: [...], thresholds: {...} }
   - LIFECYCLE_THRESHOLDS constant (all in one place, tagged with research source):
     { frequencyFatigueCold: 3.0, frequencyFatigueWarm: 5.0, minConversionsForDecision: 50, minImpressionsPerAd: 500, learningPhaseEvents: 50, learningPhaseDays: 7, dormancyResetDays: 7, dormancyMinAgeDays: 14, dormancyActivityPct: 30, maxBudgetIncreasePct: 20, budgetCooldownDays: 3, killThresholdMultiplier: 2.0, killMinImpressions: 1000, scaleMinRoasMultiplier: 1.5, scaleMinDays: 3, cpaVarianceHealthyPct: 10, cpaVarianceWatchPct: 30, pauseCpaMultiplier: 1.5, pauseMinDays: 5 }
   - recommendBudgetType(campaignContext): returns "lifetime" or "daily" based on campaign stage/purpose:
     - First campaign / testing → lifetime (hard cap, safety)
     - Scaling proven campaign → daily (flexible for increases)
     - Time-limited promotion → lifetime (natural end date)
     - Always-on prospecting → daily (no natural end)

2. playbooks/testingStrategyPlaybook.js — campaign structure decision tree
   - Export: recommendCampaignStructure({ budgetTier, businessType, objective, hasProductCatalog }), getWinnerGraduationCriteria(), getContinuousTestingRules()
   - Returns { structure, reasoning, creativeSpec } — structure drives creative generation, NOT the reverse
   - Decision tree (evaluated in order):
     a. Ecommerce + product catalog + $50+/day → ASC (Advantage+ Shopping Campaign)
        - Research: Meta reports ASC drives ~12% lower CPA vs manual for ecommerce
        - creativeSpec: product-specific variations from catalog
     b. Budget under $100/day → DCO within Advantage+ campaign
        - One ad set, asset_feed_spec with component arrays (5 images × 5 headlines × 5 descriptions × 3 CTAs)
        - Meta tests all combinations automatically — no budget splitting needed
        - Research: Meta recommends DCO for smaller advertisers. Jon Loomer, Foxwell Digital confirm outperformance at low budgets.
        - creativeSpec: { images: 5, headlines: 5, descriptions: 5, ctas: 3, format: "components" }
     c. Budget $100-300/day → ABO testing (15-20%) + CBO scaling (80-85%)
        - creativeSpec: { adsPerAdSet: 1, adSets: 3-4, format: "distinct_ads" }
     d. Budget $300+/day → Same ABO + CBO, more parallel tests
        - creativeSpec: { adsPerAdSet: 1, adSets: 5-6, format: "distinct_ads" }
   - Exception: if user explicitly provides fixed complete creatives (not components) and count < 3, fall back to Advantage+ with static ads
   - DCO implementation note: push endpoint needs asset_feed_spec support — logic in 4A playbook, push wiring deferred to 4B
   - Winner graduation: p < 0.05, outperformance > 15%, 500+ impressions, 5+ days
   - Continuous testing rule: always reserve 15-20% budget for new creative

3. playbooks/creativeStrategyByBusinessType.js — recommendations, NOT hard locks
   - Export: getCreativeStrategy(businessType), getRecommendedFormats(businessType)
   - Cover: ecommerce, service_local, service_online, saas
   - Each business type returns: recommended formats, angle priorities, image direction, copy guidance
   - Surface as recommendations with context, e.g.: "UGC-style imagery typically outperforms polished studio for ecommerce (Meta Creative Shop data). Your own data will override this once available."
   - Do NOT hardcode specific performance multipliers ("UGC is 2.3x better") — no reliable research for exact numbers
   - When user data exists, show their actual breakdown: "Your benefit hooks: 2.1% CTR. Your curiosity hooks: 0.8% CTR."
   - Starting defaults are research-backed (Meta Creative Shop, Triple Whale data)

4. playbooks/scalingDecisionPlaybook.js — guardrails with configurable thresholds
   - Export: getScaleThresholds(), getPauseThresholds(), getRevertRules()
   - Import and compose existing SCALING_RULES from scalingPlaybook.js — don't duplicate
   - Scale gate: ROAS >= 1.5x break-even for 3+ consecutive days, learning exited, frequency below fatigue threshold
     - 1.5x is a configurable default, not a hard research number — reasoning: need profitability buffer
   - Pause gate: CPA > 2x target after 1,000+ impressions with no improving trend. CPA > 150% target for 5+ days post-learning.
   - Revert rule: after scaling, if CPA rises >15% from pre-scale baseline within 48h, revert and wait 3 days
   - Additional cases to handle:
     - Budget acceleration burn-in: Meta often overspends first 24h after increase — account for this in CPA evaluation
     - Seasonal CPM inflation: flag scaling during high-CPM periods (reference seasonalityMultipliers.js)
     - Audience size cap: frequency rising with budget increase = audience too small for this spend level

5. playbooks/funnelMessagingPlaybook.js — angle priority by audience temperature
   - Export: getAngleWeights(audienceTemperature)
   - Cold: Benefit > Curiosity > Social Proof > Promo (priority ORDER, not percentage weights — specific percentages are NOT research-backed)
   - Warm: Social Proof > Benefit > Promo > Urgency
   - Hot: Promo > Urgency > Social Proof > Benefit
   - Explicitly note in PLAYBOOK_META: these are conventional defaults, not hard science. Override with user's actual performance data when available.

6. CHAT INJECTION MECHANISM — update assembleCampaignContext() in buildCampaignContext.js:
   - After building the data block, import and call detectLifecycleStage(freshData)
   - Inject a [STRATEGIC FRAMEWORK] block AFTER the data and BEFORE the RULES section
   - Injection includes:
     - Primary stage + evidence
     - Alerts for secondary signals (from allSignals)
     - Stage-specific do/don't rules
   - Keep injection concise: 100-200 tokens per relevant section. Primary stage rules + any alerts. NOT the entire playbook.
   - Only inject when freshData is available. If Meta API fails, skip — AI still has stored health data. Add one-line note: "Live metrics unavailable — analysis based on stored data only."
   - Example injection for dormant campaign:
     "[STRATEGIC FRAMEWORK]
     Stage: DORMANT (92 days since last activity, 18% activity ratio)
     Signal: Campaign existed 260 days, only spent for ~47 days. Learning phase is RESET.
     Do: If re-testing this product, create a new campaign. $20+/day budget, 3+ creatives. Duplicating often outperforms resuming.
     Don't: Do NOT suggest 'just unpause it.' The algorithm has no learning data. Resuming means 5-7 days of inflated CPAs with no guarantee of recovery.
     Alert: N/A"
   - Example injection for learning with secondary concern:
     "[STRATEGIC FRAMEWORK]
     Stage: LEARNING (2 of 3 ad sets in LEARNING status, day 4 of ~7)
     Signal: Campaign needs ~50 optimization events to exit learning. Currently at ~28.
     Do: Wait. Do not change budget, audience, or creative. Tell the user to wait 3-4 more days.
     Don't: No budget changes (>20% triggers learning reset). No creative pauses. No audience edits.
     Alert: Frequency is 3.2 and rising (threshold: 3.0). Not actionable during learning, but once learning exits, creative refresh may be needed immediately."

7. DATA ENHANCEMENT — update summarizeDailyTrend() in src/services/analysis/fetchFreshData.js:
   - Currently only extracts spend and frequency per day from daily insights
   - Add extraction of: daily conversions (from actions), daily conversion_value (from action_values), daily ROAS (conversion_value / spend)
   - Return additional fields: dailyRoas (array of per-day ROAS), roasTrend (recent 3-day avg vs prior 4-day avg, same pattern as spendTrendPct), dailyConversions (array)
   - This enables real declining detection (consecutive ROAS drops) instead of proxy signals

Each playbook must have PLAYBOOK_META (lastReviewed, nextReviewDue, sources with URLs). Tag each threshold with research quality: "Meta documented", "practitioner consensus", or "configurable default".

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the sub-phase. Commit: "Phase 4A: strategy playbooks with lifecycle detection and chat injection"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Verify all 5 playbook files exist in playbooks/
3. Each file has PLAYBOOK_META with sources and threshold research tags
4. Test lifecycle detection (construct mock freshData objects):
   - Campaign with learningStatus "LEARNING" on an ad set → primaryStage "learning"
   - Campaign with daysDormant > 7 → primaryStage "dormant" (takes priority over any other signal)
   - Campaign with activityRatio.pct < 30 AND campaign age > 14 days → primaryStage "dormant"
   - Campaign with activityRatio.pct < 30 AND campaign age 3 days → should NOT be dormant (age gate)
   - Campaign with frequency >3.0 and rising → primaryStage "declining"
   - Campaign in learning but frequency >3.0 → primaryStage "learning" WITH alert about frequency
   - Verify allSignals object contains evaluations for ALL stages regardless of primary
5. Test recommendCampaignStructure:
   - tier_0 + ecommerce + no catalog → DCO
   - tier_0 + ecommerce + catalog → ASC
   - tier_2 + any → ABO + CBO
6. Read assembleCampaignContext — verify it calls detectLifecycleStage and injects [STRATEGIC FRAMEWORK]
7. Read summarizeDailyTrend — verify it now returns dailyRoas, roasTrend, dailyConversions
8. Verify LIFECYCLE_THRESHOLDS exports all threshold constants

**Frontend (manual):**
1. Open a dormant campaign (paused for 7+ days) → ask "should I restart?" → Blot should immediately say NO and cite dormancy days + learning reset, not hedge
2. Open an active campaign with good metrics → ask "should I scale?" → Blot should reference specific ROAS vs break-even threshold and cite the scale gate rules
3. Open a campaign with rising frequency → ask "why are results getting worse?" → Blot should cite frequency fatigue threshold (>3.0) and diagnose root cause
4. Open a campaign in learning phase → ask about performance → Blot should say "wait, don't change anything" and cite days remaining / events needed. If frequency is also high, should mention it as an alert for post-learning.
5. The AI should NOT call analyze_ad_performance — data is pre-loaded via context injection

---

## 4B: Multi-Campaign Structure + DCO Push + Plan Cascade

### What & Why

Phase 4A built the playbooks and decision tree (recommendCampaignStructure). This phase wires those decisions into plan generation and the push endpoint. Three things need to happen:

1. **Multi-campaign structure in plans.** The decision tree from 4A recommends DCO / ABO+CBO based on budget and business type. proposePlanDocument needs to use this and output the right structure in plan_data.
2. **DCO push support.** For DCO campaigns, the push endpoint needs to create ads with `asset_feed_spec` (component arrays) instead of fixed creatives. For ABO/CBO, the existing per-ad push works but needs multi-campaign loop support.
3. **Plan cascade re-evaluation.** When a user changes ANY plan variable (budget, creatives, objective), Blot must re-run the full decision pipeline and update all downstream Blot-derived values. See "Plan cascade re-evaluation" in BLOT-PLAN.md for the full spec with examples.

**Key principle from design discussion:** There are two types of plan values. User-set values (budget amount, product, geo, specific creatives user provides, objective if user-chosen) are SACRED — never override. Blot-derived values (campaign structure, creative spec, budget phasing, optimization event, profitability projections) get re-evaluated when any input changes.

**Architecture note — two orthogonal structure decisions that must compose:**
- **Strategy structure** (from `recommendCampaignStructure`): DCO / ABO+CBO / Advantage+ — how many Meta campaigns and their purpose
- **Audience structure** (from `buildCampaignStructure`): broad / lookalike / retargeting — which ad sets within each campaign
- New `buildMultiCampaignStructure` composes both: calls strategy first, then distributes audiences per-campaign
- ABO test campaign: broad audience only (isolate creative variable)
- CBO scale campaign: all audience types (broad + lookalike + retargeting if available)
- Single-campaign types (DCO, Advantage+): all audiences in one campaign

**ASC deferred:** `recommendCampaignStructure` gates on `hasProductCatalog` (always false). No product catalog integration exists. ASC is effectively disabled until that's built.

```
Read BLOT-PLAN.md — focus on Phase 4B, "Plan cascade re-evaluation" section (with the 3 one-shot examples), and the "Budget intelligence strategy" section. Phase 4A playbooks must exist.

Also read:
- src/lib/ai/tools/proposePlanDocument.js (current plan generation)
- src/lib/ai/tools/proposePlanEdit.js (current plan editing — needs cascade wiring)
- src/lib/ads/business/evaluatePlanChange.js (current verdict engine — extend with cascade)
- src/services/meta/campaigns/push.js (current push — needs DCO + multi-campaign support)
- src/services/meta/ads/write.js (createCreative — needs asset_feed_spec support)
- src/lib/ads/draft/buildCampaignStructure.js (current audience-based structure)
- playbooks/testingStrategyPlaybook.js (4A — recommendCampaignStructure, creativeSpec)
- playbooks/campaignLifecyclePlaybook.js (4A — recommendBudgetType)

1. Build buildMultiCampaignStructure() in src/lib/ads/draft/:
   - Calls recommendCampaignStructure() to get strategy type
   - Calls buildCampaignStructure() per-campaign with audience constraints:
     - ABO_TEST: broad only (force isColdStart=true to suppress audience splits)
     - CBO_SCALE: all audience types
     - DCO/ADVANTAGE_PLUS: all audience types (single campaign)
   - Returns campaigns array with structure_type, purpose, budget_pct, ad_sets, creative_format, creative_spec
   - plan_data.campaigns is ALWAYS an array (single-element for small budgets, multi for ABO+CBO)

2. Update proposePlanDocument to call buildMultiCampaignStructure():
   - Replace current buildCampaignStructure() call
   - plan_data.campaigns replaces plan_data.ad_sets as the primary structure
   - Keep plan_data.ad_sets as a flattened view for backward compatibility (flatten all campaigns' ad_sets)
   - Call recommendBudgetType() — store budget_type in plan_data

3. Update push endpoint to handle multi-campaign + DCO:
   - Multi-campaign: loop over plan_data.campaigns array, create separate Meta campaigns
   - DCO: create ad with asset_feed_spec (add assetFeedSpec param to createCreative in ads/write.js)
   - CBO: pass dailyBudget/lifetimeBudget to createCampaign, do NOT set budget on ad sets
   - ABO: current behavior (budget on ad sets, is_adset_budget_sharing_enabled=false)
   - Store results: one row per Meta campaign in campaigns table with campaign_role ("test"/"scale"/"combined")
   - On failure of any campaign in the loop, archive all partially-created campaigns

4. Extend evaluatePlanChange with cascade logic:
   - After existing per-field evaluation, re-run recommendCampaignStructure, recommendBudgetType, computeProfitabilityCheck, learningPhaseViabilityCheck with hypothetical values
   - Diff against current plan
   - Add cascadedChanges to return: [{ field, oldValue, newValue, reason }]
   - Already-pushed detection: if plan has meta_campaign_id and cascade changes structure_type, set requiresMetaRecreation: true
   - DO NOT build a separate reEvaluatePlan function — extend the existing evaluatePlanChange

5. Wire cascade into proposePlanEdit:
   - After user approves, apply cascadedChanges from evaluatePlanChange to plan_data
   - Return change summary in tool result so AI can explain what changed and why

6. Add campaign_role column to campaigns table (migration)

7. Update plan brief UI — CampaignStructureSection component:
   - DCO: component counts + "Meta tests combinations automatically"
   - ABO+CBO: two-row layout showing test vs scale campaigns with budgets and purposes
   - Single campaign: current ad set view

8. special_ad_categories detection:
   - Map brand_kit industry to Meta categories (real estate → HOUSING, lending/mortgage → CREDIT, staffing/recruiting → EMPLOYMENT)
   - Store in plan_data, pass to createCampaign

After completing, update BLOT-PLAN.md. Commit: "Phase 4B: multi-campaign structure, DCO push, plan cascade re-evaluation"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. Read proposePlanDocument — verify it calls buildMultiCampaignStructure and outputs campaigns array with structure_type
3. Verify plan_data.campaigns is always an array (single-element for small budgets, multi for large)
4. Verify plan_data.ad_sets still exists as flattened backward-compat view
5. Read push.js — verify DCO path creates asset_feed_spec, ABO/CBO path creates separate campaigns
6. Read ads/write.js — verify createCreative supports assetFeedSpec parameter
7. Read evaluatePlanChange — verify it returns cascadedChanges array alongside verdicts
8. Test cascade with mock data:
   - Change budget from $400 to $2,000 → structure should change from DCO to ABO+CBO, event should step up
   - Change creative count from 5 to 2 with format "fixed_ads" → should switch away from DCO to Advantage+ static
   - Change objective from SALES to LEADS → optimization event should change, profitability reframed
9. Read proposePlanEdit — verify it applies cascadedChanges after user approval

**Frontend (manual):**
1. Create campaign plan with **$50/day** budget → plan should show DCO structure with component counts
2. Create campaign plan with **$150/day** budget → plan should show ABO + CBO split with budget percentages
3. Edit the $50/day plan: change budget to $200/day → plan should automatically switch to ABO + CBO, creative spec should change from components to distinct ads, and the change should be explained
4. Edit a plan: reduce creatives to 2 fixed ads → structure should cascade (DCO → Advantage+ static)
5. For ABO+CBO plan: approve and push → check Meta Ads Manager for two separate campaigns created
6. Verify campaigns table has two rows for ABO+CBO plan with campaign_role "test" and "scale"

---

## 4C: Learning Feedback Loop

### What & Why

Right now, every new campaign starts from scratch — industry benchmarks, default angle weights, no memory of what worked before. Blot writes `product_learnings` after campaigns run (winning/losing angles, actual CPA/ROAS, variance), but the data is decorative — `prior_learnings` shows up in the plan brief as a note and nothing else consumes it.

This phase wires those learnings into plan generation as decisional data. Second-and-later campaigns for the same product start from what actually worked: historical CPA influences projections, prior winning angles bias creative selection, prior winning audiences bias the ad-set structure. Confidence is computed honestly — Meta's own learning-phase status decides how much weight a past campaign earns.

This is the AI-native compounding moat. Agencies forget; Blot doesn't. Every campaign makes Blot's next decision for that product structurally better.

### Scope (revised after audit)

The original prompt said "80% past, 20% industry, exclude losers <3 months old" — neither number is research-backed. We replace those with confidence-aware Bayesian blending using existing infrastructure (`rollupMetricsFromCampaigns.bayesianPastWeight`, the 50-event half-point that already governs the intake-side blend).

**What's in scope:**
- Use `product_id` directly from intake. Intake answers carry `dbId` (the real `products.id` UUID) — use it. Fall back to ILIKE name match only if dbId absent. **Do NOT use `products[0].id` — that's `shopify_product_id` which can be a `manual-<timestamp>` string, not a UUID.**
- Filter `product_learnings` query to completed assessments only.
- Capture Meta's `learning_stage_info` into `product_learnings.actual_metrics.learning_status` at write time. Apply confidence multipliers when blending CPA.
- Populate `audience_insights` (currently always-null ghost field) from adset-level `test_evaluations` — `lifecycleUpsert.js` already writes them, only the read path is missing.
- Persist `meta_adset_id` into `plan_data.campaigns[].ad_sets[]` (and flat `plan_data.ad_sets[]`) during push. **Required for audience_insights** — without it, `winner_entity_id` can't be mapped back to `audience_type`.
- Bayesian-blend historical CPA → expose `expected_cpa_cents` on plan_data alongside (not replacing) `target_cpa_cents`.
- **Prior for the blend is projected CPA, NOT break-even.** Break-even is a business constraint (max allowable), not a probabilistic forecast. Projected CPA = `predictions.totalSpendCents / predictions.projectedConversions` — a real forecast derived from already-Bayesian-blended CPM/CTR/CVR.
- `pickAngle` becomes learning-aware (single-angle for now — generalizes to array in Phase 6E). **Override wins as long as angle exists in ANGLE_TYPES — do NOT gate on `candidates.includes()` (the funnel-stage filter).** Data beats theory: if benefit won for this product at SALES objective historically, it should win even though SALES maps to hot-funnel-only angles in the static playbook.
- `buildAudienceConfig` accepts `priorAudienceInsights`; winners get larger budget split.
- Surface honestly: BudgetImpactSimulator, VerdictHero, PriorLearningsNote, checkpoint variance compare against `expected_cpa_cents` when present.
- UUID validation at every boundary: hook, API route, server-side resolver. Returning empty learnings gracefully beats 500ing on non-UUID input.

**Deferred (intentionally — see BLOT-PLAN.md):**
- Multi-angle creative batches → **Phase 6E**. 4C stores `suggested_angle` singular; generalizes to array there.
- Cross-user pattern injection from `platform_benchmarks` → **Phase 9A**.
- Lead-quality / LTV feedback for service businesses → **Phase 9B**.
- Full-funnel audience escalation logic → **Phase 4G** (4C provides the data foundation).

```
Read BLOT-PLAN.md — focus on Phase 4C. Read PHASE-PROMPTS-V2.md section 4C for the full revised scope.

Wire product_learnings into plan generation as decisional data, not decoration.

CRITICAL DESIGN NOTES (learned from initial 4C run — do NOT skip):
- Intake's products[0].id is shopify_product_id ("manual-<timestamp>" for manual
  products), NOT a UUID. products.id UUID lives in products[0].dbId. Use dbId.
- The Bayesian prior for the CPA blend MUST be projected CPA (from predictions),
  NOT break-even. Break-even is a business constraint; blending toward it is
  meaningless as a forecast.
- pickAngle override must NOT gate on candidates.includes(suggestedAngle).
  Funnel-stage filter is a static playbook; user's actual data beats it.

DATA LAYER:
1. Read: src/lib/ads/business/prefillPlanFields.js, src/services/analysis/writeProductLearnings.js, src/app/api/chat/stream/bulkIntakeController.js, src/services/analysis/lifecycleUpsert.js, src/services/meta/adsets/transform.js, src/app/api/plans/[id]/push/route.js, src/services/meta/campaigns/push.js
2. Update bulkIntakeController.js product_learnings query:
   - Use coreAnswers.product_details.products[0].dbId (UUID) — validate UUID shape before querying
   - Fall back to products[0].id only if UUID-shaped; else ILIKE name match
   - Add filter: blot_assessment IN ('complete', 'complete_early_stop')
   - Include audience_insights in the select list
3. Update writeProductLearnings.js:
   - Read plan.plan_data._learningStatus (cron already syncs this); write into actual_metrics.learning_status
   - Add a second test_evaluations query for level='adset', map winner_entity_id → ad set's audience_type and config (from plan_data.ad_sets via meta_adset_id), build winning/losing audience buckets with their CPAs, write into audience_insights JSONB
   - Export the buildAudienceInsights helper for testability
   - Populate creative_count from generated_ads count for the experiment
4. Update push route + push.js:
   - push.js returns adSetMappings (positional: ad_sets[i] → metaAdSetIds[i])
   - /api/plans/[id]/push writes meta_adset_id into plan_data.campaigns[].ad_sets[] and flat plan_data.ad_sets[] after push succeeds
   - This is REQUIRED for audience_insights mapping to work

MATH LAYER:
5. New helper src/lib/ads/business/applyProductLearnings.js:
   - Input: pastLearnings array, opts { projectedCpaCents, breakEvenCpaCents (fallback only), objective }
   - Compute expectedCpaCents via Bayesian blend on completed rows only
     - Prior: projectedCpaCents (real forecast). Fall back to breakEvenCpaCents. Else return raw weighted historical avg with low confidence.
     - Confidence multiplier: SUCCESS=1.0, LEARNING=0.5, LEARNING_LIMITED=0.25, complete_early_stop=0.25
     - Exclude rows with CPA variance > 50% (decisive losers) from CPA blend
     - Reuse bayesianPastWeight (50-event half-point) on totalEvents = sum(actual.conversions × confidenceMultiplier)
   - Confidence label: high (≥100 events + all-SUCCESS), med (30-100), low (<30 OR past_weight<0.3 — prior dominating)
   - Compute suggestedAngle: pick from best-performing campaign (lowest CPA among completed); exclude angle from most-recent decisive loser
   - Compute audiencePriorities: rank audience types by historical CPA; exclude types in decisive losers' losing_audiences
   - Return { expectedCpaCents, expectedCpaConfidence, suggestedAngle, suggestedAngleRationale, audiencePriorities, learningSummary }
   - Tests: 0/1/2+ learnings; all-early-stop; mixed learning_status; conflicting winners; missing product_id; prior fallback chain; past_weight<0.3 forces low confidence

PLAN-GENERATION LAYER:
6. Update prefillPlanFields.js:
   - Compute projectedCpaCents = predictions.totalSpendCents / predictions.projectedConversions (null-safe)
   - Call applyProductLearnings with projectedCpaCents as prior
   - Pass audiencePriorities into buildAudienceConfig
   - Return expected_cpa_cents, expected_cpa_confidence, suggested_angle, suggested_angle_rationale, audience_priorities, learning_summary
7. Update src/lib/ads/business/audienceStrategy.js buildAudienceConfig:
   - Accept audiencePriorities param, expose preferredAudienceType (first entry's audience_type)
8. Update src/lib/ads/draft/buildCampaignStructure.js:
   - When preferredAudienceType present AND that type exists in the built structure AND multi-ad-set, tilt its budget_split_pct by +10pp (capped at 60%), rebalancing others proportionally and re-normalizing budget_cents
9. Update src/lib/ads/creative/creativePlanFromPlaybook.js pickAngle:
   - Accept opts.suggestedAngle; if opts.suggestedAngle in ANGLE_TYPES, use it (NO candidates.includes() gate)
   - creativePlanFromPlaybook passes opts.suggestedAngle through to pickAngle
10. Update src/lib/ads/creative/runCreativeBatchForPlan.js:
    - Pass pd.suggested_angle as opts.suggestedAngle to creativePlanFromPlaybook
11. Update src/lib/ai/tools/proposePlanDocument.js:
    - Add expected_cpa_cents, expected_cpa_confidence, suggested_angle, suggested_angle_rationale as nullish args (AI passes through from prefilled)
    - Write all into plan_data. Also write audience_priorities and learning_summary (from context)
    - Keep target_cpa_cents as break-even ceiling — unchanged

CLIENT LAYER:
12. Update src/components/features/chat/IntakeQuestionBlock/IntakeMarginCard.jsx:
    - Preserve dbId in the product_details answer payload (was dropping it)
13. New src/app/api/product-learnings/route.js:
    - GET ?product_id=<uuid> → returns { learnings: [...5 rows...] }
    - UUID regex validation — returns empty for non-UUID input (never 500)
14. New src/hooks/products/useProductLearnings.js:
    - SWR hook, UUID-validates client-side before fetching
    - Applies applyProductLearnings client-side so UI matches server-side plan_data

SURFACE LAYER:
15. Update src/components/features/chat/IntakeQuestionBlock/BudgetImpactSimulator.jsx:
    - Compute projectedCpaCents from predictions (same formula as server)
    - Call useProductLearnings(product.dbId, { projectedCpaCents, breakEvenCpaCents })
    - Pass historicalLearnings down to BudgetStrengthIndicator
16. Update BudgetStrengthIndicator.jsx:
    - Render "Your historical CPA: $X · N campaigns · confidence" tile when learnings applied
17. Update src/components/features/home/PlanBriefView/VerdictHero.jsx:
    - When plan_data.expected_cpa_cents present, add to metric row tiles. Label: "Your CPA (confidence)" branching CPA/CPL/CPC by objective
18. Update src/components/features/home/PlanBriefView/GamePlanSection.jsx PriorLearningsNote:
    - Objective-aware label (CPA / CPL / CPC)
    - Show audience insight when audience_priorities[0] present
    - Show suggested_angle_rationale when present
    - Drop made-up percentages; real numbers only
19. Update src/services/analysis/evaluateCheckpoints.js:
    - computeVariance accepts planData; writes expected_cpa_pct when plan_data.expected_cpa_cents exists
    - assessPerformance attaches regression_note when expected_cpa_pct > 20, attached to every verdict via attachNote helper (including outperforming)

TESTS:
20. Unit test every new helper and edit point: applyProductLearnings (19+), buildAudienceInsights (9+), pickAngleOverride (8+, including off-funnel-winner-still-wins test), audienceTilt (8+), evaluateCheckpoints Phase 4C section (11+), prefillPlanFields Phase 4C scenarios (3+)

WATCH FOR (pre-existing bugs that may surface during end-to-end testing):
- creativeBatchSchema.js upper bounds. tier_3 mix asks AI for 8 headlines but schema capped at 6 — generation throws AI_NoObjectGeneratedError. Bump hooks max to 8, headlines to 10, primary_text to 6, ctas to 6.

After completing, update BLOT-PLAN.md progress tracker (Day 7 row), add a "Completed" section under 4C, commit: "Phase 4C: learning feedback loop"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. `npx vitest run` — full suite passes. applyProductLearnings: 0/1/2+ learnings, mixed learning_status, all-early-stop, decisive-loser exclusion, prior fallback chain (projected → break-even → raw historical), past_weight<0.3 forces low confidence, projectedCpaCents preferred over breakEvenCpaCents when both present
3. Verify writeProductLearnings: learning_status written to actual_metrics, audience_insights populated from level='adset' test_evaluations, creative_count populated, buildAudienceInsights handles legacy flat ad_sets fallback + string-JSON variations
4. Verify bulkIntakeController uses dbId when UUID-shaped, falls back to name match, has blot_assessment filter
5. Verify push route writes meta_adset_id into plan_data.campaigns[].ad_sets[] after push succeeds
6. Verify prefillPlanFields computes projectedCpaCents and passes to applyProductLearnings. audiencePriorities flows into buildAudienceConfig → preferredAudienceType → buildCampaignStructure tilts by +10pp
7. Verify pickAngle override wins regardless of candidates.includes() — explicit test: seed benefit as suggested angle for SALES objective, confirm override applies (benefit is NOT in SALES hot-funnel candidates)
8. Verify PriorLearningsNote: objective-aware CPA/CPL/CPC labels, audience + angle rationales render from real numbers, no fabricated percentages
9. Verify evaluateCheckpoints expected_cpa variance + regression_note (fires only >20%, attached across all verdicts)
10. Verify /api/product-learnings returns [] for non-UUID input (no 500)
11. Verify IntakeMarginCard preserves dbId in output

**Frontend (manual) — use Supabase MCP to verify DB state:**
1. Insert 2+ rows in product_learnings for a test product with mixed angles, audience configs, and learning_status values (SUCCESS + LEARNING). Include populated audience_insights with winning/losing audiences.
2. Create a new campaign plan for that product via intake.
3. Budget step (BudgetImpactSimulator) should show "Your historical CPA: $X · N campaigns · confidence" as a blue tile beside break-even. Number should approximate weighted historical CPA blended ~60-70% with projected CPA (not break-even).
4. Plan brief VerdictHero should show "Your CPA (confidence): $X" metric tile alongside Break-even CPA.
5. Plan brief PriorLearningsNote should mention winning audience type AND suggested angle rationale in plain language with real $ numbers.
6. plan_data should contain expected_cpa_cents, suggested_angle, suggested_angle_rationale, audience_priorities.
7. Approve plan → creative pipeline should pick the suggested angle (verify via creative_experiments.angle_id). **Critical: if suggested_angle is off-funnel (e.g. benefit on SALES), the override still wins.** Hooks should reflect the angle (benefit → transformations, not promos).
8. Negative path: create plan for a NEW product with zero learnings. Verify no historical CPA tile in intake, no Phase 4C surfaces in plan brief, angle falls to brand-hint default.
9. Optional: simulate a checkpoint with actual CPA > 20% above historical — verify variance includes expected_cpa_pct AND assessment has regression_note.

---

## 4D: Scaling/Pausing Thresholds in Plan Brief

### What & Why

Users approve a plan and push it live, then wonder "when will Blot scale? When will it pause?" Rules exist in `scalingDecisionPlaybook.js` but aren't surfaced. Per BLOT-PLAN §1.7 — transparent reasoning with data lineage — every recommendation must show its work. This phase is the pre-launch contract: Blot tells users exactly what it'll watch for, grounded in their specific numbers (not generic percentages).

**The display:** A "Scale & Pause Rules" block in GamePlanSection replaces the generic agency-prose contingencies ("Pause and investigate"). All thresholds interpolated from the user's actual `target_cpa_cents` (break-even CPA).

**Anchoring decisions (why CPA, why break-even, why relative phrasing):**
- Pause rule anchored to `target_cpa_cents × 2` (break-even ceiling). Matches runtime — `evaluateCheckpoints` already fires `cpa_above_150pct` against break-even. Plan brief must mirror what Blot actually does.
- Scale rule expressed as CPA floor (`target_cpa_cents ÷ 1.5`). Mathematically identical to "ROAS > 1.5× break-even" but CPA reads cleaner for non-marketers. Keep one vocabulary throughout.
- Regression-alert line when `expected_cpa_cents` exists (Phase 4C): "investigate, don't pause" — anchored to historical norm, secondary to the hard break-even pause rail.
- Objective-aware cost label: reuse Phase 4C pattern (`OUTCOME_LEADS → CPL`, `OUTCOME_TRAFFIC → CPC`, default `CPA`). For `OUTCOME_AWARENESS`, skip the section — no meaningful CPA anchor.
- Relative learning-phase phrasing: "after Blot exits learning phase," not "by day 12." Learning exit is a runtime signal from Meta; absolute days invent false precision.
- HITL copy: "Blot recommends" — never "Blot will" — reinforces human-in-the-loop.

**Explicitly deferred:**
- Audience split 70/30 (originally in 4D) — removed. Current tiered viability logic in `audienceStrategy.js` is more sophisticated and research-backed; replacing regresses behavior.
- Revert rule surface + enforcement → Phase 4E. Revert requires a scale baseline that only exists once `scale_budget` records one. Surfacing an unenforceable rule = false advertising.

```
Read BLOT-PLAN.md — focus on Phase 4D.
Read the Phase 4A completed notes for `scalingDecisionPlaybook.js` (lines ~745-755) and Phase 4C completed notes for `applyProductLearnings` (lines ~880-923) before editing.

Surface scaling and pausing rules in the plan brief in plain-language CPA vocabulary, grounded in the user's break-even numbers.

1. Update buildGamePlan() (src/lib/ads/business/buildGamePlan.js):
   - Import `getScaleThresholds`, `getPauseThresholds` from `playbooks/scalingDecisionPlaybook.js`.
   - Accept `targetCpaCents`, `expectedCpaCents` (nullable), `objective` as inputs (pass them through from `proposePlanDocument.js`).
   - Add two new fields to the returned game_plan:
     - `scaling_rules`: array of structured rules. Each: `{ id, trigger, cpa_threshold_cents, days_required, after_learning_exit, action, scale_pct, source: "break_even" | "expected" }`.
       - Rule 1: id="scale_trigger", trigger="cpa_below", cpa_threshold_cents = round(targetCpaCents / 1.5), days_required = 3, after_learning_exit = true, action="recommend_scale", scale_pct = 15, source="break_even".
     - `pausing_rules`: array of structured rules.
       - Rule 1: id="pause_break_even", trigger="cpa_above", cpa_threshold_cents = targetCpaCents * 2, days_required = 5, after_learning_exit = true, action="recommend_pause", source="break_even".
       - Rule 2 (only when expectedCpaCents is set): id="regression_alert", trigger="cpa_above", cpa_threshold_cents = round(expectedCpaCents * 1.2), days_required = 3, after_learning_exit = false, action="flag_for_review", source="expected".
   - For objective === "OUTCOME_AWARENESS": return `scaling_rules: []` and `pausing_rules: []` (no CPA anchor for awareness).
   - When targetCpaCents is missing/0: return empty arrays with a note in game_plan (`rules_unavailable_reason: "no_target_cpa"`).
   - KEEP the existing `contingencies` array — `evaluateCheckpoints.js` still consumes it at runtime.

2. Update GamePlanSection (src/components/features/home/PlanBriefView/GamePlanSection/GamePlanSection.jsx):
   - Replace the existing CONTINGENCY_LABELS/ACTIONS block and its rendering (~lines 52-62, 138-152, 174-179) with a new "Scale & Pause Rules" block.
   - Read `data.game_plan.scaling_rules` and `data.game_plan.pausing_rules`. If missing (old plans), compute at runtime from `data.success_metrics.target_cpa_cents`, `data.expected_cpa_cents`, `data.objective` using a small shared helper.
   - Inline cost-label switch (3 lines, matches applyProductLearnings:245-248 pattern):
     ```
     const costLabel = objective === "OUTCOME_LEADS" ? "CPL"
       : objective === "OUTCOME_TRAFFIC" ? "CPC"
       : "CPA";
     ```
   - Render strings (dollar-formatted via existing `formatCurrency` helper):
     - Scale: "If your cost per {sale|lead|click} stays below $X for 3+ days after Blot exits learning phase, Blot recommends increasing your budget by 15%."
     - Pause: "If your cost per {sale|lead|click} exceeds $Y for 5+ days after learning, Blot recommends pausing."
     - Regression (conditional): "If your cost per {sale|lead|click} runs 20%+ above your historical $Z norm for 3+ days, Blot will flag it for review."
   - For AWARENESS objective: render a single note — "This campaign optimizes for reach and frequency. Scale/pause rules based on cost thresholds don't apply here."
   - Keep existing checkpoints rendering (day 1/3/7/14/21/28) — unchanged.

3. Shared helper: `src/lib/ads/business/buildScalePauseRules.js` (new file, ~40 lines).
   - Export `buildScalePauseRules({ targetCpaCents, expectedCpaCents, objective })` returning `{ scaling_rules, pausing_rules }`.
   - Pure function, no side effects. Consumed by both `buildGamePlan` (at plan generation) and `GamePlanSection` fallback runtime compute.
   - Source-of-truth for interpolation math — one place to update.

4. Update PATCH plan regen: `/api/plans/[id]/route.js`.
   - When `target_cpa_cents`, `expected_cpa_cents`, or `objective` changes, recompute `game_plan.scaling_rules` and `game_plan.pausing_rules` via the shared helper. Extend existing regen flow (Phase 4B added "structure" regen — follow same pattern).

5. Tests (`src/lib/ads/business/__tests__/buildScalePauseRules.test.js` — new file, vitest):
   - Scale rule interpolation: targetCpaCents=3600 → scale threshold = 2400 (break-even ÷ 1.5).
   - Pause rule interpolation: targetCpaCents=3600 → pause threshold = 7200 (break-even × 2).
   - Regression rule only included when expectedCpaCents is set.
   - Regression threshold: expectedCpaCents=2400 → regression threshold = 2880 (1.2×).
   - Objective labels: LEADS → CPL, TRAFFIC → CPC, default → CPA (label flows into the rule metadata or is computed at render — pick one, document it).
   - OUTCOME_AWARENESS → returns empty arrays.
   - targetCpaCents=0 or null → returns empty arrays with reason.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under the 4D sub-phase documenting exact files changed, test count, and any bugs surfaced during verification. Commit: "Phase 4D: scale and pause rules in plan brief, CPA-anchored and objective-aware"
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors.
2. Test suite passes (new tests + existing).
3. Read `buildGamePlan.js` — verify `scaling_rules` and `pausing_rules` flow into game_plan and cover the three objective paths (SALES/LEADS/AWARENESS).
4. Read `GamePlanSection.jsx` — verify the old `CONTINGENCY_LABELS` rendering is removed and the new block is rendered. Verify fallback runtime compute for old plans.
5. Read `buildScalePauseRules.js` — verify math matches (break-even ÷ 1.5 for scale, break-even × 2 for pause, 1.2× expected for regression).
6. Verify `/api/plans/[id]/route.js` regen includes the new fields when target_cpa_cents / expected_cpa_cents / objective changes.
7. Grep: no lingering references to the removed `CONTINGENCY_LABELS` / `CONTINGENCY_ACTIONS` exports.

**Frontend (manual):**

> **IMPORTANT — dev server restart:** After any change to `buildGamePlan.js`, `proposePlanDocument.js`, `buildScalePauseRules.js`, or `/api/plans/[id]/route.js`, kill the dev server and run `rm -rf .next && npm run dev`. Next.js HMR does not pick up server-side library changes reliably. Then hard-refresh the browser (Cmd+Shift+R). If the user reports "I don't see the new UI" after a plan generation, this is almost always the cause.

> **IMPORTANT — objective selection:** Users cannot currently pick an objective in the intake flow. `computeIntakeOptions.js:126` auto-selects `suggestedObjective` from the brand kit (`topPicks[0]?.objectiveKey`, usually OUTCOME_SALES for ecommerce, OUTCOME_LEADS for services). To exercise non-default paths during manual testing, use the workarounds listed below.

1. **SALES path (default for most accounts):** Start dev server. Create a campaign with $90 AOV, 40% margin → break-even CPA = $36. In the plan brief, verify:
   - Scale rule: "If your cost per sale stays below **$24** for 3+ days after Blot exits learning phase, Blot recommends increasing your budget by 15%."
   - Pause rule: "If your cost per sale exceeds **$72** for 5+ days after Blot exits learning phase, Blot recommends pausing."
   - Dollar amounts use `Math.round(cents/100)` rounding — verify with low-CPA products too (e.g., $7.49 break-even → $5 / $15 thresholds, math check: 7.49÷1.5=4.99, 7.49×2=14.98).

2. **LEADS path** (can't pick directly in intake). Use EITHER:
   - (a) Flip brand kit to a service business (Settings → BrandKit → change `business_type` / `industry`), generate a new plan, revert after. Or
   - (b) In chat, ask Blot to change the objective on an existing plan: "change this campaign to lead generation." This hits `proposePlanEdit` → PATCH with `regenerate: ["goal", "structure", ...]` (see `applyPlanEdit.js:18` REGEN_RULES) and recomputes `game_plan.scaling_rules` with CPL labels.
   - Verify: "cost per lead / CPL" copy replaces "cost per sale."

3. **TRAFFIC path:** Same trick — chat-driven edit ("change to a traffic campaign"). Verify "cost per click / CPC" copy.

4. **AWARENESS path:** Same trick. Verify the block renders a SINGLE explanatory note ("This campaign optimizes for reach and frequency. Cost-based scale and pause thresholds don't apply here.") with no dollar thresholds.

5. **Phase 4C regression rule:** Create a plan for a product that has ≥1 `product_learnings` row with `blot_assessment IN ('complete', 'complete_early_stop')`. Verify the plan brief shows a THIRD rule line: "If your cost per sale runs 20%+ above your historical $X norm ($Y) for 3+ days, Blot will flag it for review." where `$X` = stored `expected_cpa_cents` and `$Y` = `round($X × 1.2)`.

6. **Plan edit recompute:** On any plan, trigger a margin/AOV change via chat ("change margin to 60%"). Approve the plan edit. Refresh the plan brief and verify dollar thresholds updated (new break-even × 2 for pause, new break-even ÷ 1.5 for scale).

7. **Runtime fallback for old plans (pre-4D):** Open a plan created before this phase. Its stored `plan_data.game_plan` lacks `scaling_rules` / `pausing_rules`. The component runtime-computes from `data.success_metrics.target_cpa_cents` + `data.expected_cpa_cents` + `data.objective`. Verify the rules still render — no blank section, no crash.

8. **Supabase verification (optional, for debugging):** If rules don't render, query the plan directly:
   ```sql
   SELECT plan_data->'game_plan'->'scaling_rules' AS scale,
          plan_data->'game_plan'->'pausing_rules' AS pause,
          plan_data->'success_metrics'->>'target_cpa_cents' AS tcpa,
          plan_data->>'objective' AS obj
   FROM campaign_plans ORDER BY created_at DESC LIMIT 1;
   ```
   If `scale`/`pause` are populated but the UI is empty → stale client bundle (restart dev server + hard refresh). If they're `null` → `target_cpa_cents` missing (margin/AOV not captured in intake). If one is `[]` with `rules_unavailable_reason`, inspect the reason.

---

## 4E: Execution Tools (Campaign Actions via Chat) + Revert Wiring

### What & Why

Blot can analyze (3A/3B) and strategize (4A-4D), but it can't ACT. When Blot says "pause this underperforming ad set" or the user says "scale my budget to $30/day," the user goes to Meta Ads Manager and does it manually. A real agency executes for you.

This phase adds four campaign mutation tools (pause, resume, scale budget, duplicate), each gated by a HITL ApprovalCard. It also wires the **revert rule** bundled from Phase 4D: once `scale_budget` records a baseline, `evaluateCheckpoints` watches for 15%+ CPA rise within 48h and recommends reverting. Meta mutation functions already exist in `src/services/meta/`; this phase adds tool wrappers, the execute API route, authorization, baseline tracking, revert detection, and the ApprovalCard plumbing.

Per BLOT-PLAN §1.7 (transparent reasoning) and the CLAUDE.md HITL constraint: **no autonomous execution**. Every mutation requires user approval. Every approval produces a `decision_log` row with rationale.

```
Read BLOT-PLAN.md — focus on Phase 4E AND the Phase 4D completed section. 4D set the doc and test patterns this phase should mirror. Also re-read the "Gotchas for future sessions" block inside 4D — the dev-server-restart issue bit us once already and will bite again in 4E because we're touching server-side lib files.

## PART 1 — Preflight reads (do these before planning, do NOT write code yet)

Read each file and note what you learned. If anything contradicts the assumptions in this prompt, flag it in the gap discussion below.

- src/lib/ai/tools/buildToolsForMode.js — how tools are registered per mode, where `hasCampaignContext` is computed, what it contains
- src/lib/ai/tools/proposePlanEdit.js — the canonical HITL ApprovalCard pattern. 4E tools must match this structure exactly (return shape, tool name convention, client-side approval flow)
- src/services/meta/campaigns/write.js — `updateCampaign`, `copyCampaign` (does it copy creatives natively? reset start_time? carry over learning phase signals?)
- src/services/meta/adsets/write.js — `updateAdSet`, budget change semantics
- src/services/meta/ads/write.js — `bulkUpdateAds`
- src/app/api/chat/stream/streamHandler.js — how tool results stream to the client, what SSE events the client listens for on approval/rejection
- src/services/analysis/evaluateCheckpoints.js — where the post-scale watcher will hook in, how current checkpoints fire notifications
- src/services/analysis/diagnosis/rules.js — the existing `scale_opportunity` rule that needs replacement with the full `evaluateScaleReadiness()` gate
- playbooks/scalingDecisionPlaybook.js — `getScaleThresholds`, `getPauseThresholds`, `getRevertRules`, `evaluateScaleReadiness` (defined, never called today)
- src/services/meta/campaigns/push.js — establishes the pattern for creating campaigns; duplicate tool will echo parts of this

Supabase schema — read via MCP if available, else via migration files:
- `campaigns` table (columns for ownership + Meta IDs — what's the join path from meta_adset_id or meta_ad_id back to user_id?)
- `decision_log` table (shape, columns, required vs optional fields). Document what's there.
- `campaign_plans` table (plan_data JSONB — confirm no existing `scaling_history` key)
- `campaign_metrics_daily` (confirm it has the per-day CPA / spend / conversions fields needed for baseline compute)

## PART 2 — Gap discussion (bring these to me as numbered questions with your recommendations BEFORE writing a plan)

Mirror the flow we used in 4D. Do not skip this step. For each question below, answer with what the preflight reads revealed, then give your recommendation and why.

Q1. **scaling_history location.** When a user scales one ad set inside a multi-campaign (ABO+CBO) plan, where does the baseline attach?
    Options:
    (a) `plan_data.scaling_history[]` — single array per plan, each entry carries `{ entity_type, entity_id, ... }`. Simple read, but all history for all entities is in one blob.
    (b) `plan_data.campaigns[i].ad_sets[j].scaling_history[]` — nested per-entity. Clean mapping, harder to scan globally for cooldown checks.
    (c) A new top-level `scaling_history` array on the `campaigns` (entity) table row. Out of scope unless migration is already approved.
    Pick one. Explain the revert-watcher read path and how cooldown is enforced across entities.

Q2. **Revert recommendation trigger path.** Once `evaluateCheckpoints` detects the revert condition, how does the recommendation reach the user?
    Options:
    (a) Cron → creates notification row → user clicks → new chat with scaling_history in context → AI calls `recommend_revert_scale` tool → ApprovalCard surfaces
    (b) Cron → writes a `revert_needed` flag on `plan_data` → on next chat the AI sees flag → proactively surfaces the tool
    (c) Cron → creates a `pending_recommendations` row with full ApprovalCard payload → campaign panel renders it directly, no AI roundtrip needed
    Pick one. This is the biggest architecture call in 4E — the wrong choice means rework. Reference what's already in 1E (notification navigation) and 3D (cron + email alerts).

Q3. **Authorization model for POST /api/campaign-actions/execute.** User sends `entity_type` + `entity_id` (Meta ID). How do we verify ownership without trusting the client?
    Map out the join paths based on the preflight reads:
    - campaign: `campaigns WHERE meta_campaign_id = ? AND user_id = ?`
    - adset: `campaigns JOIN ??? WHERE meta_adset_id = ? AND user_id = ?` — fill in the join
    - ad: similar
    If a lookup path doesn't exist in schema, flag it as a blocker.

Q4. **Learning-phase guardrail for scale_budget.** Meta resets learning on >20% budget change ([Meta documented](https://www.facebook.com/business/help/214319341922580) — already cited in scalingDecisionPlaybook). What's the right behavior?
    Options:
    (a) Hard reject — tool returns error, no card surfaces
    (b) Soft warning — card renders with a prominent warning ("Still in learning — scaling will reset it"), proceeds on approve
    (c) Use `detectLifecycleStage` from Phase 4A to check stage. If `primaryStage === "learning"`: block or warn (pick one)
    Same question for revert — don't trigger revert recommendations on campaigns in learning. Recommend both gates.

Q5. **Plan/Meta drift.** When `scale_budget` fires, does the local `plan_data.ad_sets[i].budget_cents` (or `campaigns[i].ad_sets[j].budget_cents` per 4B) update to match?
    The plan is the living document per 4B. If we don't update, future analysis reads stale budgets. If we do, we need to hit all layers of the multi-campaign structure plus the flat `ad_sets` legacy array. Recommend the strategy and implementation path.

Q6. **decision_log schema adequacy.** Does the existing table support what this phase writes? Minimum columns: `user_id`, `campaign_id` (FK), `action_type` ('pause'|'resume'|'scale'|'duplicate'|'revert'), `entity_type`, `entity_id` (Meta ID), `params` JSONB, `result` JSONB, `error` TEXT, `executed_at`.
    - If yes: confirm and move on.
    - If no: CLAUDE.md forbids schema changes without explicit approval. Flag it, stop, and ask me before proposing a migration.

Q7. **copyCampaign behavior.** Based on reading `src/services/meta/campaigns/write.js` — does Meta's copy API copy creatives, ad sets, and targeting natively, or do we need to re-push creative after? If not native, duplicate_campaign scope grows (needs to re-fetch creatives from plan + repush). Report what you found and whether the tool needs expanded scope.

After I answer, produce a tight plan (~6–8 file changes, modeled on 4D's plan doc), then wait for approval before building.

## PART 3 — Tools to build (after plan approval)

Tool shape pattern: match `proposePlanEdit` exactly. Each tool is an AI-callable function that returns structured ApprovalCard data. Approval triggers a POST to `/api/campaign-actions/execute`.

### Tool 1: `src/lib/ai/tools/pauseCampaignEntity.js`
- Tool name: `pause_entity`
- Params (zod): `entity_type` enum(campaign|adset|ad), `entity_id` (Meta ID), `reason` (string, ≥ 10 chars — force the AI to justify with data)
- Returns: ApprovalCard payload `{ action: "pause", entity_type, entity_id, entity_name, current_status, reason }`
- `entity_name` comes from a DB lookup against `campaigns` (or joined tables per Q3)
- On approval: API route calls the appropriate Meta write function with `status: "PAUSED"`, then updates the local `campaigns.status` column to match, then writes `decision_log`
- On rejection: logs dismissal with `decision_log.result = "dismissed"`, no mutation

### Tool 2: `src/lib/ai/tools/resumeCampaignEntity.js`
- Tool name: `resume_entity`
- Same pattern as pause, `status: "ACTIVE"`
- Additional ApprovalCard field: `warnings` array. If the entity was dormant ≥ 7 days (per `campaignLifecyclePlaybook.detectLifecycleStage`), include: `"Resuming after extended pause — learning phase likely reset."` (research: Meta Help Center on learning reset + practitioner consensus on 7-day threshold, already documented in 4A playbook)

### Tool 3: `src/lib/ai/tools/scaleBudget.js`
- Tool name: `scale_budget`
- Params: `entity_type` enum(campaign|adset), `entity_id`, `new_budget_cents` (int, positive), `reason` (≥ 10 chars)
- **Guardrails** (fail fast, return error, do NOT surface card):
  - Increase > 50% in a single change → reject
  - Entity in learning phase (per Q4 decision) → reject or warn per Q4
  - Cooldown: if most recent `scaling_history` entry for this entity is < `getRevertRules().cooldownDays` (3 days) old → reject with "Cooldown: last scaled N hours ago"
- Before the card: compute projected ROAS / CPA impact of the new budget (use `computeBudgetImpact` if applicable). Include in the card payload so the user sees "at $X/day, expected CPA $Y."
- On approval: API route calls `updateCampaign` or `updateAdSet` with new `daily_budget` or `lifetime_budget`
- **Baseline snapshot on approval:** compute `baseline_cpa_cents` = trailing 7-day CPA from `campaign_metrics_daily` for this entity (not the aggregate plan — the specific entity being scaled). Append to scaling_history per Q1 decision. Entry shape:
  ```
  { scaled_at: ISO, entity_type, entity_id, baseline_cpa_cents, previous_budget_cents, new_budget_cents, baseline_source: "trailing_7d" | "insufficient_data_fallback", reverted_at: null }
  ```
- **Plan drift update per Q5:** if Q5 decision is "update in place," also mutate `plan_data.campaigns[i].ad_sets[j].budget_cents` (and legacy flat `plan_data.ad_sets`) so future analysis reads the current state.

### Tool 4: `src/lib/ai/tools/duplicateCampaign.js`
- Tool name: `duplicate_campaign`
- Params: `campaign_id` (Meta ID), `new_name` (string), `reason`
- Guardrails: require the source campaign belongs to the current user (Q3 join path)
- On approval: calls `copyCampaign` (scope confirmed or expanded per Q7). New campaign must default to PAUSED status so the user can review before launching.
- Creates a new `campaigns` table row linked to the same `plan_id`. If Q7 confirmed creatives don't auto-copy, this phase must include the re-push logic OR scope down duplicate to an explicit warning ("Duplicated structure only — re-approve creatives before launch").

### Tool 5 (NEW): `src/lib/ai/tools/recommendRevertScale.js`
- Tool name: `recommend_revert_scale`
- Triggered per Q2 decision path
- Params: `entity_type`, `entity_id`, `scaling_history_index` (which entry to revert)
- Returns ApprovalCard with: `current_cpa_cents`, `baseline_cpa_cents`, `rise_pct`, `previous_budget_cents`, `reason_text`, source provenance ("Threshold based on practitioner consensus — Marpipe, Admetrics. Not Meta-documented.")
- On approval: calls `scale_budget`'s execution path internally with `previous_budget_cents`. Marks the original scaling_history entry `reverted_at: ISO`.

## PART 4 — API route

### `src/app/api/campaign-actions/execute/route.js` (NEW)
- Method: POST
- Body: `{ action_type, entity_type, entity_id, params }`
- Flow:
  1. `getAuthUser()` → if no user, 401
  2. Authorization lookup per Q3 → if entity doesn't belong to user, 403
  3. Dispatch to the appropriate Meta write function
  4. On success: write `decision_log` row, update local DB (campaigns.status, campaign_plans.plan_data if applicable)
  5. On failure: write `decision_log` with `error` populated, return 500 with the Meta error message
- For `scale`: also write `scaling_history` entry per Q1
- Returns: `{ success: boolean, entity, error? }`

## PART 5 — Revert rule wiring (the Phase 4D deferred piece)

### Runtime watcher: `src/services/analysis/evaluateCheckpoints.js`
- Add a new check function (e.g., `evaluateRevertConditions`) that runs per campaign per cron pass
- Read most recent `scaling_history` entry per Q1 location
- Window: `scaled_at` between 24h and 72h ago. The 24h grace covers Meta's budget acceleration burn-in (documented in `getRevertRules().budgetAccelerationGracePeriod`). The 72h outer bound is the monitor window (`getRevertRules().monitorHours` = 48 + 24 grace).
- Compute current CPA: trailing 24-48h post-scale from `campaign_metrics_daily` (exclude the grace period)
- If `(current_cpa - baseline_cpa) / baseline_cpa >= getRevertRules().cpaRiseThresholdPct / 100` (15%): fire revert via Q2 trigger path
- Skip check when entity is in learning phase (Q4)

### Replace simple scale rule: `src/services/analysis/diagnosis/rules.js`
- Find `scale_opportunity` (the simple 1.5x ratio + healthy composite match). Replace with a call to `evaluateScaleReadiness()` from scalingDecisionPlaybook (full gate: ROAS consecutive days, learning exited, frequency, cooldown, delivery issues, seasonal warnings)
- The returned `{ canScale, reasons, warnings }` shape feeds the diagnosis rule's prescription and card text

### Plan brief update: `src/components/features/home/PlanBriefView/GamePlanSection.jsx`
- Extend the Scale & Pause Rules block (from Phase 4D) to include a revert_rule tile — only when `scaling_rules` is non-empty (AWARENESS and no-target-cpa paths skip)
- Copy: "After any scale, Blot watches CPA for 48h. If it rises 15%+ from the pre-scale baseline, Blot will recommend reverting."
- Secondary muted copy for honesty: "This threshold is based on practitioner consensus (Marpipe, Admetrics) — not Meta-documented."

### `src/lib/ads/business/buildScalePauseRules.js` (extend from Phase 4D)
- Add a `revert_rule` field to the returned object (only when scaling_rules is non-empty):
  ```
  revert_rule: {
    id: "revert_watch",
    cpa_rise_threshold_pct: 15,
    monitor_hours: 48,
    source: "practitioner_consensus",
    sources_cited: ["Marpipe", "Admetrics"]
  }
  ```
- Corresponding test coverage: revert_rule present when scaling_rules exist, absent when AWARENESS / no_target_cpa

## PART 6 — Registration and wiring

### `src/lib/ai/tools/buildToolsForMode.js`
- Register all 5 tools in `"analyze"` and `"execute"` modes, gated on `hasCampaignContext === true`
- `recommend_revert_scale` may need broader gating depending on Q2's trigger path

### Dev-server-restart reminder (from 4D)
This phase modifies `evaluateCheckpoints.js`, `buildScalePauseRules.js`, the new API route, and `buildToolsForMode.js`. ALL server-side. After changes:
```
# Stop dev server, then:
rm -rf .next && npm run dev
```
Hard-refresh browser. Next.js HMR does not pick up server-side lib or API route changes reliably.

## PART 7 — After completion

Mirror the Phase 4D completion doc structure in BLOT-PLAN.md. The "Completed" section under 4E must include:

1. **File list** — every file changed + one-line description of what each does (pattern: 4D completed section, ~10 bullets).
2. **End-to-end verified** — actual test run with real data. Minimum:
   - A `scaling_history` entry written by executing `scale_budget` on a test campaign (paste the JSONB blob)
   - Supabase query confirming `decision_log` row inserted
   - A simulated revert condition (manually insert a scaling_history entry dated 25h ago with low baseline_cpa_cents, force a metrics row with high post-scale CPA, run cron, confirm revert recommendation surfaces)
   - Confirmation that the plan brief renders the "revert watch" line beneath the scale/pause rules
3. **Gotchas for future sessions** — any surprise that bit you during the build (HMR, auth edge case, Meta API quirk, test flakiness)
4. **Product architecture notes** — decisions future phases need to know:
   - Where scaling_history lives (Q1 resolved)
   - Trigger path for revert (Q2 resolved)
   - Authorization join paths (Q3 resolved)
   - Learning-phase gate semantics (Q4 resolved)
   - Plan/Meta drift strategy (Q5 resolved)

Also update the progress tracker row for Day 7 to mark 4E done.

Commit: "Phase 4E: execution tools (pause, resume, scale, duplicate) + revert wiring"
Push without being asked (per user's feedback_proactive_push memory).
```

### Testing

**Claude Code — automated checks:**
1. `npm run build` — no errors, no warnings introduced
2. Full test suite passes. New tests required:
   - `scaleBudget.test.js` — guardrail paths (>50%, learning phase, cooldown)
   - `buildScalePauseRules.test.js` extensions — revert_rule present/absent cases
   - `evaluateCheckpoints.test.js` extensions — revert condition detection, 24h grace window, 72h outer bound
   - `authorization.test.js` — at least one test per entity_type verifying wrong-user is rejected
3. Grep: zero lingering references to the old simple `scale_opportunity` match in diagnosis/rules.js
4. Grep: `decision_log` writes appear in every mutation path (pause, resume, scale, duplicate, revert, dismissal)

**Frontend (manual) — golden path scenarios:**

> Same dev-server-restart rules as 4D. Touch a lib file, restart and hard-refresh.

1. **Pause happy path:** View a live campaign in the panel. In chat: "pause this campaign, CPA is too high." Expect ApprovalCard with the pause payload + the reason visible. Approve → verify in Meta Ads Manager the campaign is paused, `campaigns.status` in DB is updated, `decision_log` row appears with `action_type: "pause"`.

2. **Scale happy path:** Campaign at $20/day. Chat: "scale to $25/day." ApprovalCard shows projected impact. Approve → Meta shows $25/day, `plan_data.scaling_history` gets a new entry (paste it, check `baseline_cpa_cents` looks right), `plan_data.ad_sets[i].budget_cents` or `plan_data.campaigns[i].ad_sets[j].budget_cents` updates per Q5.

3. **Learning-phase gate:** Find a campaign in learning (confirm via `detectLifecycleStage`). Try to scale → expect the behavior chosen in Q4 (hard reject or warn).

4. **>50% guardrail:** Campaign at $20, chat "scale to $50" → expect rejection. Verify no ApprovalCard, no `scaling_history` entry, optionally a `decision_log` row with `error: "increase_exceeds_50_pct"`.

5. **Cooldown guardrail:** Scale once, immediately try to scale again → expect rejection citing cooldown. Verify the cooldown duration matches `getRevertRules().cooldownDays` (3 days).

6. **Revert end-to-end** (highest value test):
   - Scale a campaign. Record the `scaling_history` entry.
   - Manually insert a fake `scaling_history` entry dated 25h ago with a low `baseline_cpa_cents` (via Supabase UPDATE) to force the revert condition
   - Insert fake `campaign_metrics_daily` rows for the same entity with CPA >15% above the fake baseline
   - Trigger the cron manually (or wait)
   - Verify revert recommendation appears via the Q2 trigger path (notification + chat, or pending_recommendations card, etc.)
   - Approve → verify budget restored on Meta, `scaling_history[N].reverted_at` timestamp set, `decision_log` row with `action_type: "revert"`

7. **Duplicate:** Chat "duplicate this campaign as 'Test B'." ApprovalCard appears. Approve → verify new campaign exists on Meta as PAUSED, new `campaigns` DB row, linked to same `plan_id`. If Q7 revealed creatives don't auto-copy, verify the ApprovalCard warned about this upfront.

8. **Authorization:** Get another user's `meta_campaign_id` (can be your secondary test account). In browser devtools, fire a POST to `/api/campaign-actions/execute` with that entity_id. Expect 403. Verify no mutation happened on Meta.

9. **Plan brief — revert watch line:** After scaling a campaign, reload the plan brief. Scale & Pause Rules block should now include the revert watch line ("After any scale, Blot watches CPA for 48h...") beneath the pause rule. Secondary provenance line ("practitioner consensus") should be visible.

**Supabase verification queries (for debugging when things don't fire):**
```sql
-- Most recent decision_log entries
SELECT * FROM decision_log WHERE user_id = :uid ORDER BY executed_at DESC LIMIT 10;

-- scaling_history on a plan
SELECT plan_data->'scaling_history' FROM campaign_plans WHERE id = :plan_id;

-- Campaign status sync between DB and intent
SELECT id, status, meta_campaign_id, updated_at FROM campaigns WHERE meta_campaign_id = :meta_id;

-- Verify plan/Meta drift closed (Q5)
SELECT plan_data->'campaigns' FROM campaign_plans WHERE id = :plan_id;
```

If the revert recommendation doesn't fire, the most likely causes in order: (a) `scaled_at` outside the 24–72h window, (b) insufficient `campaign_metrics_daily` rows post-scale for baseline compute, (c) Q2 trigger path not wired end-to-end, (d) learning-phase gate (Q4) blocking check.

---

## 4H: Chat Context Awareness & Panel Chat — COMPLETED

> **Done 2026-04-20.** Shipped as 4 commits: 4H.1 chip, 4H.2 product context, 4H.3 panel-switch history, plus 4H.4 polish (sticky chat scope decoupled from panel state — the spec always implied this; first pass bound chip 1:1 to panel, corrected during testing). See BLOT-PLAN.md 4H "Completed (2026-04-20)" block for full details (file list, design decisions, gotchas).

### What & Why

When a user opens a campaign panel, the chat silently gets campaign context injected into the system prompt. But the user has no idea. They can open a campaign, switch to products, come back to chat, and not know what the AI is currently "seeing." The same chat can talk to different campaigns just by opening/closing panels, with zero visual indication.

This creates confusion: *"Is Blot still looking at my Summer Sale campaign or did it switch when I opened products?"* An agency account manager always tells you what they're looking at. Blot should too.

This phase adds: (1) a context indicator chip in the platform TopBar showing what the chat currently has access to, (2) product panel chat support (same pattern as campaign chat), and (3) context history so the AI can reference both panels when the user switches mid-conversation.

```
Read BLOT-PLAN.md sections:
- #### 4H: Chat Context Awareness & Panel Chat (scope)
- Architecture: Unified Analysis Path (in progress) — context injection path
- #### 4E Completed + Post-ship follow-ups (very recent work, don't step on)

Read these files before writing any code:
- src/contexts/WorkspaceContext.jsx (activePanel, panelData, openPanel, closePanel, URL sync)
- src/app/(platform)/TopBar.jsx (existing platform TopBar — add the chip here)
- src/components/features/platform/WorkspaceShell.jsx (how panels render)
- src/components/features/platform/PersistentChatPanel/useChatOrchestration.js (how pageContext gets sent with messages — RECENTLY EDITED for plan-panel persistence, read carefully to avoid regressing)
- src/app/api/chat/stream/route.js (line ~687 onwards: where pageContext is read, hasCampaignContext computed, system prompt injected)
- src/services/analysis/buildCampaignContext.js (assembleCampaignContext — the pattern to follow for products)
- src/components/features/platform/panels/ProductsPanel.jsx (products panel — see what props it takes for product selection)

Build three things as separate commits:

## 1. Context indicator chip in TopBar

Add a subtle chip to the platform TopBar that shows what chat is currently seeing.

- Read activePanel + panelData from useWorkspace()
- When activePanel === "campaigns" with a campaignId: fetch the campaign name (reuse useMetaCampaign hook or a lighter DB lookup) and render a small chip: "Chatting with: <campaign name>"
- When activePanel === "products" with a productId: chip reads "Chatting with: <product name>"
- Otherwise: no chip (general chat — TopBar stays lean)

Chip behavior:
- Click the chip body → calls openPanel(activePanel, panelData) — opens or focuses the panel if user closed it
- Click X on the chip → closePanel() — clears chat context. Panel also closes (matches the closePanel contract).
- Chip style: subtle, muted, small. Does NOT dominate the TopBar. Left-aligned or center-aligned, not pulling focus from New Chat button.

Keep the chip component ≤ 60 lines. No new state — read from existing context.

Testing:
- Open a campaign → chip appears with that campaign's name
- Close the campaign panel (X button on the panel) → chip stays (chat still has context per the current session)
- Click the chip body → panel re-opens with the same campaign
- Click X on the chip → panel closes AND chip disappears (general chat)
- Open products panel → chip switches to "Chatting with: <product name>"

## 2. Product chat — assembleProductContext

Follow the assembleCampaignContext pattern exactly.

Create src/services/analysis/assembleProductContext.js:
- Signature: `async function assembleProductContext(supabase, userId, productId)`
- Returns a formatted string block (or empty string on error — never throws)
- Block shape:
  ```
  [PRODUCT CONTEXT: <name>]
  Price: $X | Margin: Y% | AOV: $Z
  Description: <short>
  Shopify: <synced/manual>

  Campaign history (N campaigns run for this product):
  - <campaign_name>: <outcome summary>
  - ...

  Product learnings:
  <summary of winning/losing angles + audiences from product_learnings table>
  ```

Fetches in parallel (Promise.all):
- `products` row (name, price, margin_percent, description, images)
- `campaign_plans` where plan_data->'product_details'->'products'->0->>'dbId' = productId (plus the legacy 'id' match)
- `product_learnings` where product_id = productId, status IN ('complete', 'complete_early_stop')

Error handling: try/catch wrapper, return "" on any failure. Log to console.

Wire into src/app/api/chat/stream/route.js:
- Near line 694 where panel branches are handled, add:
  ```
  if (safeContext.panel === "products" && safeContext.productId) {
    const productCtx = await assembleProductContext(supabase, user.id, safeContext.productId);
    finalSystemPrompt += productCtx || `\n\n[PAGE CONTEXT]\nThe user currently has the products panel open. Viewing product ID: ${safeContext.productId}`;
  }
  ```
- Do NOT set hasCampaignContext — that's campaign-specific. The 4E campaign action tools shouldn't fire on products.

Testing:
- Open a product → chat: "what's the profit margin on this product?" → AI should answer from injected context, not from a tool call
- Chat: "what campaigns have run for this?" → AI should cite campaign history
- Chat: "what worked best in past campaigns?" → AI should cite product_learnings

Do NOT build edit_product_field tool — that's Phase 4I.4 scope.

## 3. Context history — panel switches within a conversation

When the user switches panels mid-conversation, inject a "switched from X to Y" note into the system prompt so the AI can reference both.

Implementation:
- In the chat stream route, read the last assistant message's metadata to see what pageContext was in play last time
- Compare with the current turn's pageContext
- If different AND both non-null, append to systemPromptOverride:
  ```
  [PAGE CONTEXT SWITCH]
  Previously: <prev panel/entity name>
  Now: <current panel/entity name>
  If the user references "that" or "the other one," they may mean the previous context.
  ```

Keep this additive — don't lose either context. The AI should be able to say: "You were just looking at Campaign X which had a $37 CPA. This product's margin means you'd need CPA below $25 to be profitable."

Storage: the last pageContext per conversation lives on the last assistant message's metadata (no new schema).

Testing:
- Open campaign A, ask about CPA → AI answers
- Switch to products panel, ask "is this product compatible with that campaign's budget?" → AI should reference BOTH campaign A AND the current product

## Gotchas from recent 4E work

- Dev server needs a hard restart after any server-side lib change: `rm -rf .next && npm run dev` + hard-refresh browser. Next.js HMR doesn't reliably reload server-side lib code.
- Don't touch `useChatOrchestration.js:272-290` — that's the just-fixed prev-conv-id auto-close for the plan panel. The chip "click body to reopen" flow needs to survive without tripping that logic.
- The chat stream route recently got two new injection blocks (notification context + multi-action detection). Slot product context near the existing panel-branch logic; don't invent a new injection pattern.
- `hasCampaignContext` gates campaign action tools. Products panel should NOT set it true — products don't have scale/pause/etc.

## Commit pattern

Each of the 3 parts as its own commit:
- "Phase 4H.1: context indicator chip in TopBar"
- "Phase 4H.2: product chat context injection"
- "Phase 4H.3: panel switch context history"

After all three ship, update BLOT-PLAN.md 4H section with a "Completed (YYYY-MM-DD)" block mirroring the 4E pattern: file list + what each does + gotchas.
```

### Testing

Each sub-part has its own manual test walk-through in the prompt above. After each commit:

1. `npm run build` — no errors, no warnings introduced
2. Full vitest suite passes (~640+ tests pre-existing)
3. Dev server hard-restart (`rm -rf .next && npm run dev`) + browser hard-refresh before manual tests
4. Work through the "Testing" block under that sub-part's section

After all three ship, sanity checks:
- Chip shows for campaigns + products, hides for no-panel
- assembleProductContext returns a formatted block (check server logs)
- Panel switch mid-conversation: AI references both contexts cleanly

---

## 4I: Action UX Polish — COMPLETED (2026-04-20)

Shipped as six commits on `gar/full-agency-platform`:
- `4401629` — 4I.1 ApprovalCard redesign (verb-leads hierarchy, WarningChip, mobile stacking, danger-solid variant)
- `07237a1` — 4I.1 follow-up: collapse two redundant magnitude warnings into one severity-scaled warning; rename disclosure "Why Blot suggests this" → "Reasoning"
- `612d2a6` — 4I.1 warning-quality pass: add pauseEntity learning-phase warning, drop generic/informational warnings from resume/duplicate/archive, gate Reasoning disclosure on `is_proactive`
- `6b72b6b` — 4I.3 notification greeting rewrite (drop `**title**\n\nbody` template + filler CTA)
- `3bc6e26` — 4I.4 inline campaign selector (new `ask_campaign_for_action` tool, picker → action handoff)
- `ee4d39a` — 4I.2 timed-pause tracking (migration + pauseEntity `resume_after_days` + cron watcher + pre-rendered resume card)

Full completed notes (what changed, why, gotchas for later phases) are in BLOT-PLAN.md under `### Phase 4: Performance & Learning` > `#### 4I: Action UX Polish`.

### Durable learnings from this session (apply to future phase sessions)

**Design workflow that worked:** for UI redesigns, build a temporary preview route under `/design-preview/<topic>/page.jsx` with current + proposed components side by side, add the route to `middleware.js` publicRoutes, use `/browse` to screenshot at desktop + mobile, iterate until the user approves, then migrate the proposed code into production files and delete the scaffold. Better than commit-then-visual-review.

**Action-card product rules (saved to memory as `feedback_action_card_principles.md`):**
1. Reasoning disclosure on proactive cards only. Reactive cards (user-initiated) don't show it — the user already has their own reason.
2. Every warning must be user-specific (tied to the user's actual data) AND research-backed (citable source). Don't restate what the verb already says.
3. Silence beats hedging. If the data needed to make a check isn't available, don't fire a conditional "if..." warning.

Apply these whenever adding new action tools (e.g., future 4I.4 product actions, 4G funnel actions, 4F audience actions).

**Tool-side gotchas:**
- Supabase MCP is read-only — `apply_migration` + `execute_sql` writes fail. Migration files get committed, but the user applies them via `supabase db push` or the dashboard. Don't assume the migration is live just because the file is in git.
- Next.js dev server caches the service-file module graph between cron hits. After editing a file deep in `src/services/` that gets imported by a route handler, restart the dev server before testing the cron — hot-reload doesn't always invalidate the full import chain.
- The unified action card (`CampaignActionApprovalCard`) renders for ALL six action types (pause/resume/scale/revert/duplicate/archive). Adding a new action type means updating `VERB_COPY` + `buildTersePrimary` + `buildDetail` + `buildResultSummary` — and mirroring each in `MultiActionApprovalCard`. These are duplicated today; extract to `src/components/features/chat/_shared/` if a third approval-card surface ever appears.

<details>
<summary>Original 4I prompt (kept for reference)</summary>

### What & Why

Phase 4E shipped the execution engine (pause/resume/scale/duplicate/archive/revert + adaptive cooldown + multi-action card). Testing end-to-end surfaced four rough edges that are UX polish, not blockers:

1. ApprovalCard design isn't the most user-friendly. Rows feel dense. Warning block contrast could be better. Mobile stacking untested.
2. When a user says *"pause for 10 days,"* Blot pauses but doesn't track the 10 days or re-notify. Users expect Blot to remember time-bounded actions.
3. Notification-opened chats render the greeting as a hardcoded `**title**\n\nbody` string — inconsistent with Blot's normal chat markdown formatting.
4. Without a campaign panel open, saying *"pause my campaign"* dead-ends. Blot should surface a campaign picker inline.

Each is small-to-medium scope. Best done in a fresh Claude Code session (Phase 4E overran context at the end — better to start 4I clean so the model can design the ApprovalCard redesign with a full context window).

```
Read BLOT-PLAN.md Phase 4I for full scope.

Ship these as separate commits in one session (they're orthogonal):

### 4I.1 — ApprovalCard redesign

Run /design-shotgun or /plan-design-review on CampaignActionApprovalCard and MultiActionApprovalCard. Focus:
- Row visual hierarchy (action verb should lead, not compete with entity name)
- Warning block: amber-on-amber is hard to read; consider neutral border + amber accent
- Confirm-button color on archive: currently apricot, check accessibility contrast
- Loading/error/empty states
- Small-screen stacking (buttons should wrap cleanly)
- Source-citation line typography (currently 9-10px, may be below readable size)

Critical files:
- src/components/features/chat/CampaignActionApprovalCard/CampaignActionApprovalCard.jsx
- src/components/features/chat/MultiActionApprovalCard/MultiActionApprovalCard.jsx

Do NOT change the data contracts (pending_action payload shape). Just the render.

### 4I.2 — Timed-pause tracking

Feature: "pause this for 10 days" → Blot tracks + notifies.

Implementation:
- Migration: add `resume_at TIMESTAMPTZ` + `resume_reason TEXT` to `campaigns` (additive, nullable). OR create a `scheduled_resumes` table if you prefer loose coupling.
- `src/lib/ai/tools/pauseEntity.js` — add optional `resume_after_days` param (integer 1-365). When set, payload carries `resume_at` ISO timestamp.
- `src/app/api/campaign-actions/execute/route.js` — on pause with resume_at, write to campaigns.resume_at.
- `src/services/analysis/evaluateCheckpoints.js` — new `evaluateScheduledResumes(adminClient, userId)` function. Queries campaigns where `status='paused' AND resume_at <= now`. For each, fires a notification via `renewOrCreateNotification` with type `recommend_resume:<entity_type>:<entity_id>`.
- `src/app/api/conversations/route.js` — extend `tryBuildProactivePendingAction` to also handle `recommend_resume` types: build a pre-rendered resume ApprovalCard with the original reason.
- Once resumed OR resume_at cleared, null out campaigns.resume_at.

Test:
- SQL-insert a campaign row with resume_at set to 1 hour ago
- Trigger cron
- Verify notification + chat pre-renders the resume ApprovalCard

### 4I.3 — Notification chat message formatting

Today the greeting message for notification-opened chats is a hardcoded `**${title}**\n\n${body}` string. The rendering is inconsistent with how AI-generated chat messages look.

Implementation:
- src/app/api/conversations/route.js — rewrite the greeting builder so it uses Blot's house markdown (same headings, bullet style, source citations, etc. that ReactMarkdown renders in ChatMessage.jsx).
- Or: move greeting composition to a small helper that outputs the same structure an AI response would, including any source citations from the notification metadata.
- Verify rendering matches a typical AI response — compare visually.

### 4I.4 — Inline campaign selector for action without panel

Today: chat in home mode (no panel) → "pause my campaign" → AI asks which one in text.

Better: AI calls a new tool `ask_campaign_for_action({ intent: "pause" | "scale" | ..., question })` that returns a CampaignSelectionChoice payload. The existing CampaignSelectionChoice component (src/components/features/chat/CampaignSelectionChoice/) already exists — reuse it.

Implementation:
- New tool `src/lib/ai/tools/askCampaignForAction.js` — accepts intent + question, queries user's live + paused campaigns, returns `prompt_for_choice: "campaign_selection"` with `intent` field threaded through.
- Client-side: on selection, attach the chosen campaign to the NEXT user message's pageContext (campaign_id, panel="campaigns" equivalent) so hasCampaignContext becomes true for that turn.
- Add to buildToolsForMode for analyze/converse/plan modes when hasCampaignContext is FALSE (mutually exclusive with campaign action tools — AI picks selector when no context, picks action tools when context exists).

After all four ship, update BLOT-PLAN.md Phase 4I to move items into a Completed subsection. Commit each as 4I.1, 4I.2, 4I.3, 4I.4.
```

### Testing

Each sub-phase has its own manual test in the prompt. Run `npm run build` + full `npx vitest run` after each commit.

</details>

---

## Phases 5-7

Phases 5-7 prompts are in BLOT-PLAN.md. When you reach them, write a focused prompt following the pattern above. Each sub-phase = one Claude Code session = one commit. Key references:

- **Phase 5 (Intake Redesign):** Single-page form, past campaign selection, geo auto-detect. Read BLOT-PLAN.md Phase 5.
- **Phase 6 (Creative):** Service templates, Fal.ai integration, review panel, quality gates. Read BLOT-PLAN.md Phase 6.
- **Phase 7 (Campaign Panel):** Campaign list redesign, funnel view, recommendation cards, performance orb, living document, post-test review. Read BLOT-PLAN.md Phase 7.

---

## 7D: Plan as Living Document (pre-push audit + post-push live mode)

### What & Why

PlanBriefView is the single surface a user sees between "Blot generated a plan" and "the campaign is live." It's currently stacked with sections built up across multiple earlier passes — VerdictHero, StrategySection, CampaignStructureSection, GamePlanSection, CreativeCapacityCard, ShowTheMath, AdvancedDetails. Some of these still earn their place. Some restate each other. Some read like agency prose instead of the data the user actually needs.

Before we bolt on "living document" transformation (post-push actuals-vs-projections + Blot Activity timeline), we need to audit what the pre-push view is doing and cut what doesn't justify itself. One clean pass, not two overlapping rewrites.

Jobs/Rams bar: every section, every sentence, every label must justify its place. Default to removing.

```
Read BLOT-PLAN.md — focus on Phase 7D (both parts).

Rework PlanBriefView in two connected parts. Part A before Part B — a clean pre-push baseline makes the live-mode transition simpler.

====================
PART A — Pre-push content audit
====================

1. Read every section component in src/components/features/home/PlanBriefView/:
   - PlanBriefView.jsx (the composer)
   - VerdictHero.jsx
   - StrategySection.jsx
   - CampaignStructureSection/ (whole folder)
   - GamePlanSection.jsx
   - CreativeCapacityCard.jsx
   - ShowTheMath.jsx
   - AdvancedDetails.jsx
   - BudgetEditModal.jsx
   - PlanFooter.jsx

2. For EACH section, write a one-line verdict: KEEP / TIGHTEN / MERGE / CUT, with the reason. Bring this list back to me as numbered decisions BEFORE editing code. I want to approve the cut list first.

3. Criteria for the audit:
   - Cut agency prose. Any paragraph that reads like a deck — replace with the actual number + one plain-language sentence.
   - Flag duplicate information. VerdictHero predictions + ShowTheMath math + StrategySection reasoning often restate the same thing. One source of truth per fact.
   - Every dollar/percentage must have plain-language context (see feedback memory: plain-language metrics, no tildes, dollar-context for every metric, no em dashes/semicolons in UI copy).
   - CampaignStructureSection only renders when pd.campaigns exists. Verify the branch still makes sense with Phase 4B multi-campaign data. If it's duplicating StrategySection + GamePlanSection, merge.
   - AdvancedDetails: what's actually inside it, when would a user open it, should it stay collapsed by default, is any of it now obsolete.
   - Default to removing when in doubt. A shorter plan brief reads more confidently than a thorough one.

4. After I approve the cut list, implement the changes:
   - Do NOT change the data contract (plan_data shape stays the same). This is content + hierarchy only, not schema.
   - Respect the 50-80 lines per file rule. Break up long sections.
   - Follow plain-language feedback memory: no em dashes, no semicolons, no jargon.
   - If a section gets deleted, delete the file — no "removed" comments, no dead re-exports.

====================
PART B — Post-push live mode
====================

Once the plan is pushed to Meta and the campaign is live, PlanBriefView transforms from "here's what we're going to do" to "here's how it's going."

5. State-driven render. Read plan.status (draft / approved / pushed) and campaigns.status (live / paused / archived). When pushed+live, switch into "live mode."

6. In live mode, projection sections flip to actuals-vs-projections:
   - Each predicted metric (CPA, ROAS, conversions, spend pace) renders alongside its actual measured value
   - Trend indicator: plum dot (above projection), slate dot (on target), apricot dot (below projection) — matches the existing dot pattern in CampaignDetailContent Section 1 per Phase 7B
   - Source of actuals: campaign_metrics_daily (same hook pattern already used in CampaignDetailContent)

7. CPA/ROAS trend display with target overlay:
   - Sparkline or small line chart, projected target as a horizontal reference line
   - Read from campaign_metrics_daily, 14 days of data max
   - If less than 3 days of data, show "Trend available after 3 days" placeholder instead of a jittery micro-chart

8. Blot Activity timeline:
   - Chronological list of audit_log entries scoped to this plan/campaign
   - Icon per action type: pause, resume, scale, duplicate, archive, creative-swap
   - Plain-language one-liner: "Paused for 10 days on your request" / "Scaled daily budget $40 → $80 (+100%)" / "Duplicated as 'Winter Sale — New Angle'"
   - Relative timestamp ("2 days ago"), absolute on hover
   - Most recent first, cap at 20 entries with "Show all" expand

9. Pre-launch sections that stop making sense after launch:
   - GamePlanSection timeline (the week-by-week projection of learning/optimize/scale phases) — collapse into a "Plan as launched" reference block, one-click to re-expand. The user wanted to see the plan before approval. After launch, they want to see what's happening now.
   - CreativeCapacityCard — keep but add actual impressions-served counter next to projected capacity
   - StrategySection — KEEP visible (the reasoning is still useful as campaign context), but note if any decision has been overridden by a post-launch Blot action (e.g. "Originally ABO, scaled winning creative to CBO on day 6")

10. Design decisions to surface BEFORE writing code (bring them back as questions):
    - Does ShowTheMath stay identical (original projections for reference) or update to actuals-vs-projected deltas?
    - Does StrategySection stay (original reasoning) or evolve (reasoning + what changed)?
    - Live-mode vs pre-push: same component with conditional rendering, or two separate composers in PlanBriefView.jsx? (I lean: same component, conditional. Avoid divergence.)

====================
Scope guardrails
====================

- No schema changes. plan_data shape is locked. audit_log and campaign_metrics_daily already exist from earlier phases.
- No new libraries. If a sparkline is needed, use inline SVG or whatever chart approach is already in the codebase (check if one exists first).
- Follow the Jobs/Rams design principles in CLAUDE.md. Less, but better. Every pixel is a decision.
- If Part B would push the session past a reasonable scope, STOP after Part A, commit, and open Part B as a follow-up. A clean pre-push baseline shipped is worth more than a half-done live mode.

After completing, update BLOT-PLAN.md: mark progress tracker status and add a "Completed" section under 7D with:
- The cut list with final decisions (what was kept / tightened / merged / cut and why)
- Any design decisions made during Part B
- Any follow-ups deferred (flag for 7E, 7F, etc.)

Commit per part:
- "Phase 7D Part A: PlanBriefView pre-push audit + cut" (after Part A)
- "Phase 7D Part B: PlanBriefView live-mode transition" (after Part B)
```

### Testing

**Claude Code — run these checks:**
1. `npm run build` — no build errors
2. `npm run lint` — no lint errors
3. Read every file in `src/components/features/home/PlanBriefView/` after the cut — no unused imports, no dead component files, no commented-out sections
4. Grep for any references to cut components — if a component is deleted, every caller must be updated
5. Verify `plan_data` shape is unchanged (diff the prop contract in PlanBriefView against before)

**Frontend (manual):**
1. Open a draft plan in the Plan panel — verify the pre-push content reads cleanly and no section feels redundant
2. Approve the plan — verify "approved" state still renders correctly (no live mode yet)
3. Push a plan to Meta (sandbox / test ad account) — verify live mode activates
4. In live mode: check that each projection has its actual value next to it with a trend dot
5. Check the Blot Activity timeline renders at least one entry (the push itself should log to audit_log)
6. Verify GamePlanSection collapses into "Plan as launched" after push, and can be re-expanded
7. Test at 375px width (mobile) — live mode should stack cleanly, sparklines should fit or fall back

---

## 10A: Landing Page Review & Polish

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

## 10B: Subscription Gating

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

## 10C: Payment Recovery & Token Validation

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

## 11A: Pre-Launch Integration Verification

### What & Why

This is not a coding session — it's a verification session. Before launch, every external integration needs to work end-to-end on the **production** deployment (Vercel). One broken OAuth redirect, one missing env var, one expired API key, and the entire user experience breaks.

This is the checklist you run through on Day 10, mark everything pass/fail, fix any failures, and then ship.

```
Read BLOT-PLAN.md — focus on Phase 10A.

This is the pre-launch checklist. Run through every integration on the PRODUCTION deployment (Vercel) to verify it works end-to-end. This is NOT a coding session — it's a verification session.

For each integration, test the actual flow and report pass/fail:

1. META: Test OAuth connect, ad account selection, pixel detection, campaign push (test account), cron sync. Check App Review status. Register webhook URL in Meta App Dashboard (Settings → Webhooks → Ad Account), verify GET handshake succeeds, use Meta's webhook test tool to fire a test ad_review_feedback event, confirm notification appears in bell.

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
