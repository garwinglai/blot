# Campaigns Feature - Implementation Plan

Add a campaigns page to list Meta ad campaigns with status filtering, and a campaign detail page with chat integration.

---

## Overview

**Goal:** Allow users to view and manage their Meta ad campaigns within Blot, with AI-powered advice.

**Key Features:**
1. List all campaigns (drafts, active, paused)
2. Filter by status
3. Click to view campaign details + performance metrics
4. Chat with Blot for optimization advice

---

## Phase 1: Database Schema

**File:** `supabase/migrations/20260125_create_campaigns.sql`

Create a `campaigns` table to cache synced Meta campaigns:

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| platform | text | "meta" (extensible for Google, etc.) |
| platform_campaign_id | text | Meta campaign ID |
| ad_account_id | text | Meta ad account ID |
| name | text | Campaign name |
| objective | text | AWARENESS, CONVERSIONS, etc. |
| status | text | ACTIVE, PAUSED, DRAFT, ARCHIVED |
| daily_budget | integer | Budget in cents |
| lifetime_budget | integer | Lifetime budget in cents |
| start_time | timestamptz | Campaign start |
| end_time | timestamptz | Campaign end |
| insights | jsonb | Cached performance data |
| synced_at | timestamptz | Last sync from Meta |
| created_at | timestamptz | Created locally |

---

## Phase 2: Meta API Service

**Files to create in `src/services/meta/`:**

| File | Purpose |
|------|---------|
| `campaigns.js` | Fetch campaigns from Meta Graph API |
| `insights.js` | Fetch campaign performance metrics |
| `index.js` | Barrel export |

**Key functions:**
```javascript
// campaigns.js
getCampaigns(accessToken, adAccountId)
getCampaign(accessToken, campaignId)
updateCampaignStatus(accessToken, campaignId, status)

// insights.js
getCampaignInsights(accessToken, campaignId, dateRange)
getAccountInsights(accessToken, adAccountId, dateRange)
```

---

## Phase 3: API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/campaigns` | GET | List user's campaigns (from DB) |
| `/api/campaigns/sync` | POST | Sync campaigns from Meta |
| `/api/campaigns/[id]` | GET | Single campaign with insights |
| `/api/campaigns/[id]/insights` | GET | Detailed performance metrics |

---

## Phase 4: Data Hook

**File:** `src/hooks/useCampaigns.js`

```javascript
export function useCampaigns(options = {}) {
  // options: { status: 'all' | 'active' | 'paused' | 'draft' }
  
  // Returns:
  // - campaigns: Campaign[]
  // - loading: boolean
  // - error: Error | null
  // - sync: () => Promise<void>
  // - refetch: () => void
  
  // Uses SWR with standard caching config
}
```

---

## Phase 5: Navigation Update

**File:** `src/data/navigation.js`

Add "Campaigns" to the Ads dropdown:

```javascript
ads: {
  title: "Ads",
  items: [
    { label: "Campaigns", href: "/ads/campaign" }, // NEW
    { label: "Generator", href: "/ads/generator" },
    { label: "Gallery", href: "/ads/gallery" },
  ],
},
```

---

## Phase 6: UI Components

### Folder Structure:
```
src/components/features/campaigns/
├── CampaignsPage/
│   ├── CampaignsPage.jsx       # Main page (~50 lines)
│   ├── CampaignList.jsx        # List with status tabs
│   ├── CampaignCard.jsx        # Individual campaign row
│   ├── CampaignFilters.jsx     # Status filter tabs
│   ├── EmptyState.jsx          # No campaigns / not connected
│   ├── useCampaignsPage.js     # Page-specific logic
│   └── index.js
├── CampaignDetailPage/
│   ├── CampaignDetailPage.jsx  # Split view layout
│   ├── CampaignInsights.jsx    # Left: metrics & charts
│   ├── CampaignChat.jsx        # Right: Blot chat panel
│   ├── InsightCard.jsx         # Individual metric card
│   └── index.js
└── index.js
```

---

## Phase 7: Route Pages

**File:** `src/app/(platform)/ads/campaign/page.jsx`
```jsx
import { CampaignsPage } from '@/components/features/campaigns';

export default function CampaignsRoute() {
  return <CampaignsPage />;
}
```

**File:** `src/app/(platform)/ads/campaign/[id]/page.jsx`
```jsx
import { CampaignDetailPage } from '@/components/features/campaigns';

export default function CampaignDetailRoute({ params }) {
  return <CampaignDetailPage campaignId={params.id} />;
}
```

---

## Phase 8: Campaign Detail Layout

### Left Side (60%): Campaign Insights
- Key metrics cards:
  - Total Spend
  - Impressions
  - Clicks
  - CTR (Click-through rate)
  - Conversions
  - Cost per Result
- Date range selector (last 7 days, 30 days, lifetime)
- Simple trend indicators (up/down arrows)
- Optional: Line chart for spend over time

### Right Side (40%): Blot Chat
- Pre-seeded with campaign context in system prompt
- Campaign data passed to AI for context-aware advice
- Suggested prompts:
  - "How can I improve this campaign's CTR?"
  - "Is my budget being spent efficiently?"
  - "What audience should I target next?"

---

## Execution Order

| Step | Task | Est. Files |
|------|------|------------|
| 1 | Update navigation.js | 1 |
| 2 | Create Meta campaigns service | 3 |
| 3 | Create database migration | 1 |
| 4 | Create API routes | 4 |
| 5 | Create useCampaigns hook | 1 |
| 6 | Create CampaignsPage components | 6 |
| 7 | Create CampaignDetailPage components | 5 |
| 8 | Create route pages | 2 |
| 9 | Add empty/not-connected states | 1 |

**Total: ~24 files**

---

## Key Considerations

### Edge Cases

1. **No Meta connection**
   - Show empty state with "Connect Meta" CTA
   - Link to Settings > Integrations

2. **Connected but no campaigns**
   - Show "No campaigns found" message
   - Suggest creating campaign in Meta Ads Manager
   - Provide "Sync" button to refresh

3. **Token expired**
   - Detect 401 from Meta API
   - Show "Reconnect" prompt

### Chat Context

Pass campaign data to Blot's system prompt:
```javascript
const campaignContext = {
  name: campaign.name,
  objective: campaign.objective,
  status: campaign.status,
  budget: campaign.daily_budget,
  insights: {
    spend: campaign.insights.spend,
    impressions: campaign.insights.impressions,
    clicks: campaign.insights.clicks,
    ctr: campaign.insights.ctr,
    conversions: campaign.insights.conversions,
  }
};
```

### Sync Strategy

- **On page load:** Check if `synced_at` is stale (> 5 min)
- **Manual sync:** Button to force refresh from Meta
- **Background:** Consider cron job for active users (future)

---

## Meta Graph API Reference

### Get Campaigns
```
GET /{ad_account_id}/campaigns
?fields=id,name,objective,status,daily_budget,lifetime_budget,start_time,stop_time
```

### Get Campaign Insights
```
GET /{campaign_id}/insights
?fields=impressions,clicks,spend,ctr,conversions,cost_per_result
&date_preset=last_7d
```

### Campaign Status Values
- `ACTIVE` - Running
- `PAUSED` - Paused by user
- `DELETED` - Soft deleted
- `ARCHIVED` - Archived
- `IN_PROCESS` - Being created
- `WITH_ISSUES` - Has delivery issues

---

## Future Enhancements

1. **Create campaigns from Blot** - AI generates campaign structure
2. **Pause/Resume from UI** - Direct status control
3. **Ad set & ad level views** - Drill down into campaign structure
4. **Performance alerts** - Notify when metrics drop
5. **A/B test analysis** - Compare creative performance
