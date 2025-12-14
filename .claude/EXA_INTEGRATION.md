# Exa Integration for Leads/Scrape Functionality - Research & Implementation Plan

> **Status**: Research complete, implementation deferred
> **Last Updated**: December 2024
> **Decision**: Rename "Emails" → "Outreach" when implementing

---

## Executive Summary

This document outlines a comprehensive plan for integrating Exa's Websets API into Blot.dev's Outreach -> Leads functionality. Exa provides AI-powered semantic search with automatic email enrichment, making it ideal for B2B lead generation.

---

## Part 1: Exa API Research Findings

### What is Exa Websets?

Exa Websets is a **B2B lead generation and data enrichment platform** that uses semantic AI search to find companies, people, and other entities matching specific criteria. It's designed for:
- Sales teams finding companies matching their ICP
- Recruiters sourcing candidates
- Researchers and founders identifying targets

### How It Works

1. **Natural Language Queries**: Users describe what they're looking for in plain English
   - Example: "SaaS startups in Austin focused on AI with less than 50 employees"
   - Example: "Marketing directors at e-commerce companies that raised Series A in 2024"

2. **Semantic Search**: Exa's AI decomposes the query into structured criteria and evaluates web results

3. **Automatic Enrichment**: Each result can be enriched with additional data like:
   - **Emails** (primary contact, specific roles)
   - **Phone numbers**
   - **Company details** (founding year, employee count, funding)
   - **LinkedIn profiles**
   - **Custom fields** (anything you can describe)

### Data Columns Available

Exa can return these **enrichment formats**:
| Format | Description | Example |
|--------|-------------|---------|
| `email` | Contact email addresses | "CEO email", "Sales contact" |
| `phone` | Phone numbers | "Company main line" |
| `text` | Free-form text data | "Company description", "Key products" |
| `number` | Numeric values | "Founding year", "Employee count" |
| `date` | Date values | "Last funding date" |
| `url` | Links | "LinkedIn profile", "Careers page" |
| `options` | Multiple choice from list | "Industry category" |

**Built-in Item Fields** (automatic):
- URL/Source link
- Title
- Verification status (whether it matches criteria)
- Reasoning/references explaining the match

### API Structure

**Base URL**: `https://api.exa.ai/websets/v0`

**Core Operations**:
```javascript
// 1. Create a Webset with search + enrichments
POST /websets
{
  search: {
    query: "AI startups in San Francisco",
    count: 50,
    entity: { type: "company" }
  },
  enrichments: [
    { description: "CEO or founder email", format: "email" },
    { description: "Company founding year", format: "number" },
    { description: "LinkedIn company page", format: "url" }
  ]
}

// 2. Poll for completion (or use webhooks)
GET /websets/{id}  // status: "running" | "idle"

// 3. Retrieve results
GET /websets/{id}/items
```

**Response Structure**:
```javascript
{
  id: "ws_xxx",
  status: "idle",
  searches: [...],
  enrichments: [...],
  items: [
    {
      id: "item_xxx",
      url: "https://company.com",
      title: "Company Name",
      verified: true,
      enrichments: {
        "CEO or founder email": "ceo@company.com",
        "Company founding year": 2021,
        "LinkedIn company page": "https://linkedin.com/company/xxx"
      }
    }
  ]
}
```

### Pricing & Credits

| Plan | Cost | Credits/Month | Max Results | Enrichment Columns |
|------|------|---------------|-------------|-------------------|
| Free | $0 | 1,000 | 25/webset | Limited |
| Starter | $49 | 8,000 | 100/webset | 10 |
| Pro | $449 | 100,000 | 1,000/webset | 50 |
| Enterprise | Custom | Custom | 5,000/webset | 100 |

**Credit Cost**: 10 credits = 1 verified result

### Key Limitations
- Asynchronous processing (large requests can take up to an hour)
- Results are from publicly available sources only
- Email accuracy depends on web availability
- Overly restrictive criteria may yield no results

---

## Part 2: Current Blot.dev Architecture

> **Reference**: See [CODEBASE.md](./CODEBASE.md) for full conventions

### Codebase Organization Rules

**Routes are THIN** - just import and render:
```jsx
// app/(platform)/outreach/leads/page.jsx
import { LeadsPage } from '@/components/features/outreach'
export default function LeadsRoute() {
  return <LeadsPage />
}
```

**Components follow folder pattern**:
- Each component gets a folder with `index.js` export
- Files do ONE thing, 50-80 lines max
- Break up larger components

**Services for external APIs**:
```jsx
import { createWebset, getWebset } from '@/services/exa'
```

**Hooks use SWR with standard config**:
```jsx
const { data, isLoading, mutate } = useSWR("key", fetcher, {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000,
});
```

**API routes use `getAuthUser()`**:
```jsx
import { getAuthUser } from "@/lib/utils/withAuth";
export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });
  // ...
}
```

### Existing Infrastructure

**AI Chat System** (src/lib/ai/):
- Uses Claude via LangChain (`@langchain/anthropic`)
- Streaming SSE responses
- Mention system: `@assets`, `#brand`, `/integrations`
- Context injection into system prompt

**Email/Leads Pages** (currently placeholder):
- src/components/features/emails/LeadsPage.jsx - Empty placeholder
- src/app/(platform)/emails/leads/page.jsx - Route exists

**Database** (Supabase):
- No `leads` table exists yet
- Existing patterns: `assets`, `branding`, `conversations`, `chat_messages`
- RLS security policies on all tables
- Migrations in `supabase/migrations/` (root-level)

**UI Patterns** (from Assets page):
- Grid/table display with filtering and sorting
- Upload/import functionality
- Inline editing and deletion
- Search and filter toolbar
- Component structure: `AssetsPage/` folder with `AssetsToolbar`, `AssetsContent`, `AssetGrid`, `AssetCard`

---

## Part 3: Decisions Made

### Navigation Rename: "Emails" → "Outreach"

**Why Outreach works:**
1. Encompasses: leads + emails + cold outreach + partnerships
2. Marketing-friendly but not purely "sales"
3. Clear action: "I'm doing outreach"
4. Sub-pages make sense:
   - `/outreach/leads` - Find leads
   - `/outreach/campaigns` - Send campaigns
   - `/outreach/templates` - Email templates (future)

### Query Interface
- **Claude redirects to Leads page** - If user asks Claude about leads/scraping, Claude explains the feature and links them to `/outreach/leads`
- **Dedicated UI on Leads page** - All searching happens through the Leads page interface
- **Explicit confirmation required** - User must confirm before search runs (for future paywalling)

### Enrichment Columns - User Chooses
Users select which columns to pull via **templates + customization**:

**Pre-built Templates:**
1. **Sales Prospecting** - Email, LinkedIn, Company Size, Funding Stage
2. **Supplier Search** - Email, Phone, Website, Location, Description
3. **Competitor Research** - Website, Description, Founding Year, Employee Count
4. **Custom** - User picks from all available options

**Available Enrichments:**
- Email (always included)
- Phone
- LinkedIn URL
- Website
- Company Description
- Founding Year
- Employee Count
- Location/HQ
- Industry Category
- Recent News/Updates

### Claude Integration
- Claude **cannot** trigger searches directly
- Claude **can** discuss and help refine queries before user goes to Leads page
- Claude **can** reference saved leads if user mentions them (`@leads`)
- This keeps the paywall natural - user explicitly initiates searches

### Pricing Model (Future)
| Plan | Searches/Month | Leads per Search | Extra Search |
|------|----------------|------------------|--------------|
| Free | 1 | 25 | N/A |
| Starter | 2 | 50 | $5 |
| Pro | 5 | 100 | $3 |
| Business | 10 | 200 | $2 |

**Exa Credit Math:**
- 10 Exa credits = 1 verified lead
- Starter plan ($49/mo) = 8,000 credits = 800 leads capacity
- This supports ~4-8 active users depending on usage

### Export & Display
- **In-App Table** (primary) - Clean, branded display within Blot platform
- **CSV Download** - For importing into other tools
- **JSON Download** - For developers/integrations

### Future: Outreach Integration
Down the road, the leads table will connect to outreach:
1. User reviews leads in table
2. Selects leads → "Send Outreach"
3. Claude helps craft on-brand email using `#brand` context
4. Send directly from platform (via Resend or similar)
This keeps leads → campaigns in one flow.

---

## Part 4: Expanded Vision for Outreach Section

**Current (MVP):**
- Leads → Find and scrape leads with Exa

**Near-term:**
- Campaigns → Create and send email campaigns
- Templates → Save reusable email templates

**Future:**
- LinkedIn Outreach → Auto-draft messages for LinkedIn
- PR Lists → Find journalists/publications for press outreach
- Influencer Discovery → Find relevant influencers for partnerships
- Competitor Watch → Monitor competitor mentions/activities

This makes Blot a true "Growth Platform":
- Brand (who you are)
- Content (what you create) ← Ads page
- Outreach (who you reach) ← This section
- Integrations (where you publish)

---

## Part 5: Detailed UX Flow

### Step 1: Entry Point
User navigates to `/outreach/leads`. If first time, sees empty state with:
- Illustration/icon
- "Find your next leads"
- "Describe who you're looking for and we'll find them"
- "New Search" button

### Step 2: Search Creation
Clicking "New Search" opens a multi-step flow:

**2a. Query Input**
```
┌─────────────────────────────────────────────────────────┐
│  Who are you looking for?                               │
│  ┌─────────────────────────────────────────────────────┐│
│  │ Find me organic coffee suppliers in the Portland    ││
│  │ area that do wholesale                              ││
│  └─────────────────────────────────────────────────────┘│
│                                                         │
│  Examples:                                              │
│  • "Marketing agencies in Austin with 10-50 employees" │
│  • "SaaS companies that raised Series A in 2024"       │
│  • "Freelance designers specializing in branding"      │
│                                                         │
│                              [Continue →]               │
└─────────────────────────────────────────────────────────┘
```

**2b. Template & Column Selection**
```
┌─────────────────────────────────────────────────────────┐
│  What info do you need?                                 │
│                                                         │
│  Quick Templates:                                       │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐    │
│  │ Sales        │ │ Supplier     │ │ Research     │    │
│  │ Prospecting  │ │ Search       │ │              │    │
│  └──────────────┘ └──────────────┘ └──────────────┘    │
│                                                         │
│  Or customize columns:                                  │
│  ☑ Email (always included)                             │
│  ☐ Phone                                               │
│  ☑ Website                                             │
│  ☐ LinkedIn                                            │
│  ☑ Description                                         │
│  ☐ Employee Count                                      │
│  ☐ Location                                            │
│                                                         │
│  How many leads? [50 ▼]                                │
│                                                         │
│                    [← Back]  [Review →]                │
└─────────────────────────────────────────────────────────┘
```

**2c. Confirmation**
```
┌─────────────────────────────────────────────────────────┐
│  Ready to search?                                       │
│                                                         │
│  Query: "organic coffee suppliers in Portland area      │
│          that do wholesale"                             │
│                                                         │
│  Columns: Email, Website, Description                   │
│  Results: Up to 50 leads                               │
│                                                         │
│  ┌─────────────────────────────────────────────────────┐│
│  │ This uses 1 of your 2 monthly searches              ││
│  │ (1 remaining after this)                            ││
│  └─────────────────────────────────────────────────────┘│
│                                                         │
│                    [← Back]  [Find Leads]              │
└─────────────────────────────────────────────────────────┘
```

### Step 3: Processing
After confirmation, show progress state:
```
┌─────────────────────────────────────────────────────────┐
│  Finding your leads...                                  │
│                                                         │
│  ████████████░░░░░░░░░░░░░░░░░░  32%                   │
│                                                         │
│  Found 16 of ~50 leads                                 │
│  Estimated time: 2-3 minutes                           │
│                                                         │
│  [You can leave this page - we'll notify you when done]│
└─────────────────────────────────────────────────────────┘
```

### Step 4: Results Table
Once complete, display results in a data table:
```
┌─────────────────────────────────────────────────────────────────────────┐
│  Coffee Suppliers in Portland (47 leads)           [Export ▼] [Delete] │
│  ─────────────────────────────────────────────────────────────────────  │
│  🔍 Filter...                        Sort: Relevance ▼                  │
│  ─────────────────────────────────────────────────────────────────────  │
│  │ Company          │ Email              │ Website        │ Description│
│  ├──────────────────┼────────────────────┼────────────────┼────────────│
│  │ Portland Roasters│ info@pdxroast.com  │ pdxroast.com   │ Specialty..│
│  │ Bean & Gone      │ sales@beangone.co  │ beangone.co    │ Wholesale..│
│  │ Stumptown Supply │ b2b@stumptown.com  │ stumptown.com  │ Premium...  │
│  └──────────────────┴────────────────────┴────────────────┴────────────┘
│                                                                         │
│  Showing 1-25 of 47                              [←] [1] [2] [→]       │
└─────────────────────────────────────────────────────────────────────────┘
```

### Step 5: Actions
- **Export**: Download as CSV or JSON
- **Delete individual**: Remove unwanted leads
- **Delete search**: Remove entire search and all leads
- **New Search**: Start another search

### Claude Integration UX
When user asks Claude about leads:
```
User: "Can you help me find some leads?"

Claude: "I can help you think through your search criteria.
Head to the Leads page to run your search:

→ Go to Leads (/outreach/leads)

What kind of leads are you looking for? I can help
you craft a good query before you search."
```

---

## Part 6: Implementation Plan

### Database Schema

```sql
-- Track Exa searches/websets
CREATE TABLE lead_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users NOT NULL,
  webset_id TEXT, -- Exa webset ID
  query TEXT NOT NULL,
  status TEXT DEFAULT 'pending', -- pending, running, completed, failed
  result_count INTEGER DEFAULT 0,
  enrichment_config JSONB, -- what columns to enrich
  created_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ,
  metadata JSONB
);

-- Store individual leads
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users NOT NULL,
  search_id UUID REFERENCES lead_searches,
  exa_item_id TEXT, -- Exa's item ID
  url TEXT,
  title TEXT,
  email TEXT,
  phone TEXT,
  enrichments JSONB, -- all enrichment data
  verified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  metadata JSONB
);
```

### Complexity Assessment

| Component | Effort | Risk |
|-----------|--------|------|
| Exa API integration | Medium | Low (well-documented API) |
| Database schema | Low | Low |
| API routes | Medium | Low |
| UI - Search wizard | Medium | Low |
| UI - Results table | Medium | Medium (dynamic columns) |
| Polling/progress | Low | Low |
| Usage tracking | Medium | Low |
| Claude prompt update | Low | Low |

**Total Estimate**: 1-2 weeks for MVP

---

## Part 7: Implementation Checklist

> **Updated** to follow [CODEBASE.md](./CODEBASE.md) patterns

### Phase 1: Backend Setup
- [ ] Add `exa-js` package to dependencies
- [ ] Add `EXA_API_KEY` to `.env.local`
- [ ] Create `src/services/exa/` following services pattern:
  - [ ] `client.js` - Exa SDK initialization
  - [ ] `websets.js` - Webset CRUD operations
  - [ ] `index.js` - Barrel export
- [ ] Create migration in `supabase/migrations/` (root-level, NOT in src/)
- [ ] Apply migration to Supabase

### Phase 2: API Routes
All routes use `getAuthUser()` from `@/lib/utils/withAuth`:
- [ ] `POST /api/leads/search` - Create new lead search
- [ ] `GET /api/leads/search/[id]` - Poll search status
- [ ] `GET /api/leads` - List user's leads (with search_id filter)
- [ ] `DELETE /api/leads/[id]` - Delete individual lead
- [ ] `DELETE /api/leads/search/[id]` - Delete entire search
- [ ] `GET /api/leads/export` - Export leads as CSV/JSON

### Phase 3: UI Components (Feature Structure)
Following component folder pattern with `index.js` exports:

**LeadsPage/** (main wrapper ~70 lines):
- [ ] `LeadsPage.jsx` - Main container, dynamic imports for sections
- [ ] `LeadsEmptyState.jsx` - First-time user view
- [ ] `LeadsContent.jsx` - Loading/empty/data state management
- [ ] `index.js`

**LeadsSearchWizard/** (multi-step flow):
- [ ] `LeadsSearchWizard.jsx` - Wizard container with step state
- [ ] `QueryStep.jsx` - Query input step
- [ ] `ColumnsStep.jsx` - Template/column selection
- [ ] `ConfirmStep.jsx` - Review & confirm
- [ ] `StepIndicator.jsx` - Progress dots
- [ ] `index.js`

**LeadsTable/** (results display):
- [ ] `LeadsTable.jsx` - Table container
- [ ] `LeadsToolbar.jsx` - Filter, sort, export (like AssetsToolbar)
- [ ] `LeadsRow.jsx` - Individual row with hover actions
- [ ] `LeadsColumnHeader.jsx` - Sortable headers
- [ ] `index.js`

**LeadsProgress/** (loading state):
- [ ] `LeadsProgress.jsx` - Custom progress indicator
- [ ] `index.js`

### Phase 4: Hooks (SWR Caching)
Following existing hook patterns:
- [ ] `useLeads.js` - SWR key: `"user-leads"`, config matches useBrandKit pattern
- [ ] `useLeadSearch.js` - SWR key: `"lead-search-{id}"`, polling support

```javascript
// Hook template (per CODEBASE.md)
const { data, error, isLoading, mutate } = useSWR("cache-key", fetcher, {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000,
});
```

### Phase 5: Claude Integration
- [ ] Update `src/lib/ai/prompts.js` to mention Leads feature
- [ ] Add context building for `@leads` mention in `src/lib/ai/context.js` (future)

### Phase 6: Navigation Rename
- [ ] Rename `src/app/(platform)/emails/` → `src/app/(platform)/outreach/`
- [ ] Rename `src/components/features/emails/` → `src/components/features/outreach/`
- [ ] Update `src/data/navigation.js` NAV_SECTIONS
- [ ] Update barrel export in `src/components/features/outreach/index.js`

### Phase 7: Usage Tracking (Future)
- [ ] Track searches per user per month
- [ ] Integrate with subscription plan limits
- [ ] Add Stripe metered billing for extra searches

---

## Part 8: Files to Create/Modify

> **Updated** to align with [CODEBASE.md](./CODEBASE.md) conventions

### New Files

Following the codebase organization patterns:

```
src/services/exa/                    # External service clients (per CODEBASE.md)
├── client.js                        # Exa SDK initialization
├── websets.js                       # Webset CRUD operations
└── index.js                         # Barrel export

src/app/api/leads/                   # API routes (thin, auth with getAuthUser)
├── route.js                         # GET leads list
├── [id]/route.js                    # DELETE single lead
├── search/
│   ├── route.js                     # POST create search
│   └── [id]/route.js                # GET search status, DELETE search
└── export/route.js                  # GET export CSV/JSON

src/components/features/outreach/    # Feature-specific components
├── LeadsPage/                       # Folder per component (50-80 line rule)
│   ├── LeadsPage.jsx                # Main wrapper (~70 lines like AssetsPage)
│   ├── LeadsEmptyState.jsx          # First-time user view
│   ├── LeadsContent.jsx             # Loading/empty/data states
│   └── index.js
├── LeadsSearchWizard/               # Multi-step wizard components
│   ├── LeadsSearchWizard.jsx        # Wizard container
│   ├── QueryStep.jsx                # Step 1: Query input
│   ├── ColumnsStep.jsx              # Step 2: Template/column selection
│   ├── ConfirmStep.jsx              # Step 3: Confirmation
│   ├── StepIndicator.jsx            # Dot progress indicator
│   └── index.js
├── LeadsTable/                      # Results table components
│   ├── LeadsTable.jsx               # Table container
│   ├── LeadsToolbar.jsx             # Filter, sort, export
│   ├── LeadsRow.jsx                 # Individual row
│   ├── LeadsColumnHeader.jsx        # Sortable header
│   └── index.js
├── LeadsProgress/                   # Progress/loading state
│   ├── LeadsProgress.jsx            # Progress display
│   └── index.js
└── index.js                         # Barrel export for feature

src/hooks/                           # Global hooks with SWR caching
├── useLeads.js                      # SWR key: "user-leads"
└── useLeadSearch.js                 # SWR key: "lead-search-{id}"

supabase/migrations/                 # Root-level (NOT in src/)
└── YYYYMMDDHHMMSS_create_leads_tables.sql
```

### Modified Files
```
src/lib/ai/prompts.js                # Add Leads awareness to Claude
src/app/(platform)/layout.jsx        # Navigation rename: emails → outreach
src/data/navigation.js               # Update NAV_SECTIONS
package.json                         # Add exa-js
.env.local                           # Add EXA_API_KEY
```

### Route Files (Thin Wrappers)
```jsx
// src/app/(platform)/outreach/leads/page.jsx
import { LeadsPage } from '@/components/features/outreach'
export default function LeadsRoute() {
  return <LeadsPage />
}
```

### Import Patterns (per CODEBASE.md)

```jsx
// UI components (primitives)
import { Button, Input, Dropdown, Divider } from '@/components/ui'

// Feature components
import { LeadsPage, LeadsSearchWizard } from '@/components/features/outreach'

// Services (external APIs)
import { createWebset, getWebset, getWebsetItems } from '@/services/exa'
import { createClient } from '@/services/database/client'  // Browser
import { createClient } from '@/services/database/server'  // Server/API

// Auth helper (API routes only)
import { getAuthUser } from '@/lib/utils/withAuth'

// Utilities
import { cn } from '@/lib/utils'

// Hooks (with SWR caching)
import { useLeads, useLeadSearch } from '@/hooks'

// Data/config
import { NAV_SECTIONS } from '@/data/navigation'
```

### Naming Conventions

| Type | Convention | Example |
|------|------------|---------|
| Component folders | PascalCase | `LeadsPage/`, `LeadsSearchWizard/` |
| Component files | PascalCase | `LeadsPage.jsx`, `QueryStep.jsx` |
| Non-component files | camelCase | `client.js`, `websets.js` |
| Index files | lowercase | `index.js` |
| Hooks | camelCase with `use` prefix | `useLeads.js`, `useLeadSearch.js` |
| API routes | lowercase | `route.js`, `[id]/route.js` |

---

## Part 9: UI/UX Design Guidelines

> **Goal**: Keep the Leads feature feeling like native Blot—calm, slightly playful, never generic or "plugged in."
>
> **Key Reference Files:**
> - `src/components/features/brand/AssetsPage/` — Grid layout, toolbar, cards
> - `src/components/features/settings/SettingsPage.jsx` — Side nav, lazy loading
> - `src/components/features/home/HomePage.jsx` — Empty states, transitions
> - `src/components/ui/` — Button, Input, GradientTile, AnimatedBorder, GlowEffect

---

### Page Layout Decision: CenteredLayout

The Leads page should use **CenteredLayout** (like AssetsPage), not SideNavLayout:
- CenteredLayout: `max-w-4xl` centered content, ideal for data-focused pages
- Wrap main content area in **GradientTile** for the signature Blot look

```jsx
// LeadsPage.jsx structure
<CenteredLayout>
  <div className="py-8">
    {/* Header */}
    <header className="mb-8">
      <h1 className="text-3xl font-semibold text-ink mb-2">Leads</h1>
      <p className="text-slate">Find and manage your prospects.</p>
    </header>

    {/* Main content wrapped in GradientTile */}
    <GradientTile className="overflow-hidden min-h-[400px]">
      <LeadsToolbar />
      <div className="p-4">
        <LeadsContent />
      </div>
    </GradientTile>
  </div>
</CenteredLayout>
```

---

### Blot's Design System (Actual Values)

**Colors** (from globals.css):
```css
--color-paper: #faf8f5;     /* Off-white background */
--color-ink: #2a2a2e;       /* Dark text/primary */
--color-plum: #795da5;      /* Purple primary */
--color-grape: #bba8cF;     /* Light purple accent */
--color-apricot: #F4A798;   /* Coral/orange accent */
--color-slate: #7d8791;     /* Gray text/secondary */
--color-silver: #b0b7bf;    /* Light gray borders */
```

**Opacity Patterns** (used throughout codebase):
```jsx
bg-silver/30       // Backgrounds, inputs
bg-silver/50       // Tab containers
border-silver/30   // Subtle borders
border-silver/50   // Medium borders
text-slate/60      // Secondary descriptions
text-slate/50      // Tertiary text
hover:bg-ink/10    // Ghost button hover
```

**Animation Timing** (from actual components):
- Page transitions: `duration: 0.3, ease: "easeOut"` with y: 8px offset
- Micro-interactions: `duration: 0.15` or `transition-colors`
- Shimmer/glow: 4-6s durations with staggered delays
- Button press: `animate={{ scale: 0.98 }}` with 0.15s

**Border Radius** (actual usage):
- `rounded-md` — Buttons, inputs, small cards
- `rounded-lg` — Dropdown menus, form containers
- `rounded-xl` — GradientTile, large cards, modals
- `rounded-full` — Circular buttons, spinners

---

### Component-Specific Guidelines

#### 1. Page Header (Consistent Pattern)

```jsx
// From AssetsPage - use this exact pattern
<header className="mb-8">
  <h1 className="text-3xl font-semibold text-ink mb-2">Leads</h1>
  <p className="text-slate">Find and manage your prospects.</p>
  <p className="text-slate/60 text-sm mt-1">
    Search for companies, people, or organizations
  </p>
</header>
```

#### 2. Empty State (Two Distinct States)

**Initial Empty State** (no searches yet):
```jsx
<div className="flex flex-col items-center justify-center py-16 text-center">
  <p className="text-slate">No leads yet</p>
  <p className="text-sm text-slate/60 mt-1">
    Describe who you're looking for and we'll find them
  </p>
  <Button variant="primary" className="mt-4">New Search</Button>
</div>
```

**No Results State** (search returned 0):
```jsx
<div className="flex flex-col items-center justify-center py-16 text-center">
  <p className="text-slate">No leads match your criteria</p>
  <button
    onClick={onNewSearch}
    className="text-sm text-plum hover:text-plum/80 mt-2 transition-colors"
  >
    Try a different search
  </button>
</div>
```

#### 3. Loading States (Match Existing Patterns)

**Spinner** (from AssetsContent):
```jsx
// Standard Blot spinner - silver border with plum top
<div className="flex items-center justify-center py-20">
  <div className="w-8 h-8 border-2 border-silver border-t-plum rounded-full animate-spin" />
</div>
```

**Progress for Long Operations** (Exa searches take 10-60s):
```jsx
<div className="flex flex-col items-center justify-center py-16 text-center">
  {/* Spinner */}
  <div className="w-8 h-8 border-2 border-silver border-t-plum rounded-full animate-spin mb-4" />

  {/* Progress text */}
  <p className="text-ink font-medium">Finding your leads...</p>
  <p className="text-sm text-slate mt-1">Found {count} of ~{target} leads</p>

  {/* Progress bar (optional) */}
  <div className="w-48 h-1 rounded-full bg-silver/30 overflow-hidden mt-4">
    <motion.div
      className="h-full rounded-full"
      style={{ background: "linear-gradient(90deg, #795da5 0%, #bba8cF 100%)" }}
      animate={{ width: `${progress}%` }}
      transition={{ duration: 0.3, ease: "easeOut" }}
    />
  </div>

  {/* Reassurance */}
  <p className="text-xs text-slate/60 mt-4">
    You can leave this page — we'll notify you when done
  </p>
</div>
```

**Lazy-loaded Section Loading** (from SettingsPage):
```jsx
const LeadsSearchWizard = dynamic(
  () => import("./LeadsSearchWizard").then((m) => m.LeadsSearchWizard),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
```

#### 4. Toolbar (Match AssetsToolbar Pattern)

```jsx
<div className="border-b border-silver/50 p-4">
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">

    {/* Left: Filter tabs in grouped container */}
    <div className="flex gap-1 bg-silver/50 rounded-lg p-1">
      {TABS.map((tab) => (
        <button
          key={tab.key}
          onClick={() => setActiveTab(tab.key)}
          className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
            activeTab === tab.key
              ? "bg-paper text-ink shadow-sm"
              : "text-slate hover:text-ink"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>

    {/* Right: Search + Sort + Export */}
    <div className="flex items-center gap-3">
      {/* Search input */}
      <div className="relative">
        <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate" />
        <input
          type="text"
          placeholder="Search..."
          className="w-full sm:w-48 pl-9 pr-3 py-1.5 bg-silver/30 border border-silver/50 rounded-lg text-sm text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
        />
      </div>

      {/* Sort dropdown */}
      <div className="relative">
        <select className="appearance-none pl-3 pr-8 py-1.5 bg-silver/30 border border-silver/50 rounded-lg text-sm text-ink outline-none focus:border-slate transition-colors cursor-pointer">
          <option>Newest</option>
          <option>Company A-Z</option>
        </select>
        <ChevronUpDownIcon className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate pointer-events-none" />
      </div>

      {/* Export button */}
      <Dropdown
        title="Export"
        items={[
          { label: "CSV", onClick: exportCSV },
          { label: "JSON", onClick: exportJSON },
        ]}
      />
    </div>
  </div>
</div>
```

#### 5. Multi-Step Wizard (Search Creation)

**Modal-Based Flow** (like HomeChatLibrary):
```jsx
<AnimatePresence>
  {showWizard && (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-ink/50 z-[60] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ type: "spring", damping: 25 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg"
      >
        {/* Glow border */}
        <div className="absolute -inset-[1px] rounded-xl overflow-hidden">
          <GlowEffect colors={["#795da5", "#bba8cF", "#F4A798"]} mode="rotate" blur="softest" duration={5} />
        </div>

        {/* Content */}
        <div className="relative bg-paper rounded-xl overflow-hidden">
          {/* Header with close */}
          <div className="px-6 py-4 border-b border-silver/30">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">New Lead Search</h2>
              <button onClick={onClose} className="text-slate hover:text-ink transition-colors p-1">
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Step indicator */}
            <div className="flex items-center gap-2 mt-4">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={`h-1 rounded-full transition-all duration-300 ${
                    i === step ? 'bg-plum flex-1' : i < step ? 'bg-plum w-8' : 'bg-silver/50 w-8'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Step content with transitions */}
          <div className="p-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                {stepContent}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Footer with navigation */}
          <div className="px-6 py-4 border-t border-silver/30 flex items-center justify-between">
            {step > 0 ? (
              <Button variant="ghost" onClick={goBack}>Back</Button>
            ) : <div />}
            <Button variant="primary" onClick={goNext}>
              {step === 2 ? 'Find Leads' : 'Continue'}
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>
```

#### 6. Template/Column Selector

**Use SelectableChip for Templates**:
```jsx
<div className="space-y-4">
  <h3 className="text-sm font-medium text-ink">Quick Templates</h3>
  <div className="grid grid-cols-3 gap-2">
    {TEMPLATES.map((template) => (
      <SelectableChip
        key={template.key}
        label={template.label}
        selected={selectedTemplate === template.key}
        onClick={() => setSelectedTemplate(template.key)}
        fullWidth
      />
    ))}
  </div>
</div>
```

**Custom Column Checkboxes**:
```jsx
<div className="space-y-3">
  <h3 className="text-sm font-medium text-ink">Columns to Include</h3>
  {COLUMNS.map((col) => (
    <label key={col.key} className="flex items-center gap-3 cursor-pointer group">
      <div className={`
        w-5 h-5 rounded border-2 flex items-center justify-center transition-all
        ${col.required || selectedCols.has(col.key)
          ? 'bg-plum border-plum'
          : 'border-silver group-hover:border-slate'
        }
        ${col.required ? 'opacity-70 cursor-not-allowed' : ''}
      `}>
        {(col.required || selectedCols.has(col.key)) && (
          <CheckIcon className="w-3 h-3 text-paper" />
        )}
      </div>
      <span className="text-sm text-ink">{col.label}</span>
      {col.required && (
        <span className="text-xs text-slate/60">(required)</span>
      )}
    </label>
  ))}
</div>
```

#### 7. Confirmation Step (Usage Tracking)

```jsx
<div className="space-y-4">
  <div className="space-y-2">
    <h3 className="text-sm font-medium text-ink">Search Summary</h3>
    <div className="bg-silver/20 rounded-lg p-4 space-y-2">
      <p className="text-sm text-ink">
        <span className="text-slate">Query:</span> {query}
      </p>
      <p className="text-sm text-ink">
        <span className="text-slate">Columns:</span> {columns.join(', ')}
      </p>
      <p className="text-sm text-ink">
        <span className="text-slate">Max results:</span> {maxResults}
      </p>
    </div>
  </div>

  {/* Usage warning */}
  <div className="bg-apricot/10 border border-apricot/30 rounded-lg px-4 py-3">
    <p className="text-sm text-ink">
      This uses <span className="font-medium">1 of {remaining + 1}</span> monthly searches
    </p>
    <p className="text-xs text-slate mt-1">
      {remaining} remaining after this search
    </p>
  </div>
</div>
```

#### 8. Results Table

**Table Container inside GradientTile**:
```jsx
<div className="overflow-x-auto">
  <table className="w-full">
    <thead>
      <tr className="border-b border-silver/50">
        {columns.map((col) => (
          <th
            key={col.key}
            className="px-4 py-3 text-left text-xs font-medium text-slate uppercase tracking-wide"
          >
            <button className="flex items-center gap-1 hover:text-ink transition-colors">
              {col.label}
              {sortBy === col.key && (
                <ChevronUpIcon className={`w-3 h-3 ${sortDir === 'desc' ? 'rotate-180' : ''}`} />
              )}
            </button>
          </th>
        ))}
        <th className="w-12" /> {/* Actions column */}
      </tr>
    </thead>
    <tbody>
      {leads.map((lead) => (
        <tr
          key={lead.id}
          className="group border-b border-silver/30 hover:bg-silver/10 transition-colors"
        >
          <td className="px-4 py-3 text-sm text-ink truncate max-w-[200px]">
            {lead.company}
          </td>
          <td className="px-4 py-3 text-sm">
            <a href={`mailto:${lead.email}`} className="text-plum hover:underline">
              {lead.email}
            </a>
          </td>
          {/* ... other columns */}
          <td className="px-4 py-3 text-right">
            <div className="opacity-0 group-hover:opacity-100 transition-opacity">
              <button className="p-1.5 text-slate hover:text-ink rounded-md hover:bg-silver/30 transition-colors">
                <TrashIcon className="w-4 h-4" />
              </button>
            </div>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
</div>
```

**Pagination (if needed)**:
```jsx
<div className="px-4 py-3 border-t border-silver/30 flex items-center justify-between">
  <p className="text-sm text-slate">
    Showing {startIndex + 1}-{endIndex} of {total}
  </p>
  <div className="flex items-center gap-1">
    <button
      disabled={page === 1}
      className="px-3 py-1.5 text-sm text-ink rounded-md hover:bg-silver/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      Previous
    </button>
    <button
      disabled={page === totalPages}
      className="px-3 py-1.5 text-sm text-ink rounded-md hover:bg-silver/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      Next
    </button>
  </div>
</div>
```

---

### User Flow: Complete Journey (All States)

> **Design Principle**: The Leads page is **self-contained** — no Claude AI integration.
> Claude on Home can reference existing leads (`@leads`) but cannot trigger searches.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         LEADS PAGE - STATE MACHINE                          │
└─────────────────────────────────────────────────────────────────────────────┘

                              ┌──────────────┐
                              │  FIRST VISIT │
                              │ (no searches)│
                              └──────┬───────┘
                                     │
                    ┌────────────────┼────────────────┐
                    ▼                                 ▼
           ┌────────────────┐               ┌────────────────┐
           │  NEW SEARCH    │               │ RETURNING USER │
           │   (wizard)     │               │ (has searches) │
           └───────┬────────┘               └───────┬────────┘
                   │                                │
                   ▼                                ▼
           ┌────────────────┐               ┌────────────────┐
           │   PROGRESS     │               │  SEARCH LIST   │
           │  (polling)     │               │   + RESULTS    │
           └───────┬────────┘               └───────┬────────┘
                   │                                │
                   ├──────────► SUCCESS ◄──────────┤
                   │                                │
                   └──────────► FAILURE ◄──────────┘
```

---

### STATE 1: First Visit (No Searches Ever)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads                                                                       │
│  Find and manage your prospects.                                            │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         [GradientTile]                                  ││
│  │                                                                         ││
│  │                                                                         ││
│  │                        No leads yet                                     ││
│  │                                                                         ││
│  │            Describe who you're looking for and                          ││
│  │            we'll find companies, people, or contacts                    ││
│  │                                                                         ││
│  │                    [New Search] (plum button)                           ││
│  │                                                                         ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### STATE 2: Returning User (Has Past Searches)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads                                                                       │
│  Find and manage your prospects.                                            │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │  TOOLBAR                                                                ││
│  │  ┌─────────────────────┐                                                ││
│  │  │[All Leads][By Search▼]│  🔍 Search...  Sort ▼  Export ▼  [+ New]    ││
│  │  └─────────────────────┘                                                ││
│  ├─────────────────────────────────────────────────────────────────────────┤│
│  │                                                                         ││
│  │  ┌─────────────────────────────────────────────────────────────────┐   ││
│  │  │ SEARCH HISTORY (collapsible sidebar or dropdown)                │   ││
│  │  │                                                                 │   ││
│  │  │  ▸ AI startups in SF (47 leads) — Dec 12                       │   ││
│  │  │  ▸ Coffee suppliers Portland (23 leads) — Dec 10               │   ││
│  │  │  ▸ Marketing agencies Austin (31 leads) — Dec 8                │   ││
│  │  │                                                                 │   ││
│  │  └─────────────────────────────────────────────────────────────────┘   ││
│  │                                                                         ││
│  │  ─────────────────────────────────────────────────────────────────────  ││
│  │                                                                         ││
│  │  TABLE (showing selected search or all leads)                           ││
│  │  ┌────────────┬──────────────────┬─────────────────┬──────────┬─────┐  ││
│  │  │ COMPANY    │ EMAIL            │ LINKEDIN        │ SOURCE   │     │  ││
│  │  ├────────────┼──────────────────┼─────────────────┼──────────┼─────┤  ││
│  │  │ Acme Corp  │ john@acme.com    │ linkedin.com/...│ Search 1 │ 🗑  │  ││
│  │  │ Beta Inc   │ jane@beta.io     │ linkedin.com/...│ Search 1 │ 🗑  │  ││
│  │  │ Gamma LLC  │ info@gamma.co    │ linkedin.com/...│ Search 2 │ 🗑  │  ││
│  │  └────────────┴──────────────────┴─────────────────┴──────────┴─────┘  ││
│  │                                                                         ││
│  │  Showing 1-25 of 101 leads                    [← Previous] [Next →]    ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### STATE 3: Viewing a Specific Search

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads › AI startups in SF                                    [← All Leads] │
│  47 leads found on Dec 12, 2024                                             │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │  SEARCH DETAILS CARD                                                    ││
│  │  ┌─────────────────────────────────────────────────────────────────┐   ││
│  │  │  Query: "AI startups in San Francisco with < 50 employees"      │   ││
│  │  │  Columns: Email, LinkedIn, Company Size, Funding Stage          │   ││
│  │  │  Results: 47 verified leads                                     │   ││
│  │  │                                                                 │   ││
│  │  │  [Export CSV] [Export JSON] [Delete Search]                     │   ││
│  │  └─────────────────────────────────────────────────────────────────┘   ││
│  │                                                                         ││
│  │  ─────────────────────────────────────────────────────────────────────  ││
│  │                                                                         ││
│  │  🔍 Filter these results...                           Sort: Newest ▼   ││
│  │                                                                         ││
│  │  ┌────────────┬──────────────────┬─────────────────┬──────────┬─────┐  ││
│  │  │ COMPANY    │ EMAIL            │ LINKEDIN        │ SIZE     │     │  ││
│  │  ├────────────┼──────────────────┼─────────────────┼──────────┼─────┤  ││
│  │  │ Acme AI    │ founder@acme.ai  │ linkedin.com/...│ 12       │ 🗑  │  ││
│  │  │ Neural Co  │ ceo@neural.co    │ linkedin.com/...│ 28       │ 🗑  │  ││
│  │  └────────────┴──────────────────┴─────────────────┴──────────┴─────┘  ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### STATE 4: Search In Progress

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads                                                                       │
│  Find and manage your prospects.                                            │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         [GradientTile]                                  ││
│  │                                                                         ││
│  │                      (○) spinner (plum accent)                          ││
│  │                                                                         ││
│  │                    Finding your leads...                                ││
│  │                                                                         ││
│  │                   "AI startups in San Francisco"                        ││
│  │                                                                         ││
│  │                    Found 23 of ~50 leads                                ││
│  │                                                                         ││
│  │              ████████████░░░░░░░░░░░░░░░ 46%                            ││
│  │                                                                         ││
│  │         You can leave this page — we'll notify you when done            ││
│  │                                                                         ││
│  │                        [Cancel Search]                                  ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │  Previous Searches                                                      ││
│  │  ▸ Coffee suppliers Portland (23 leads)                                 ││
│  │  ▸ Marketing agencies Austin (31 leads)                                 ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### STATE 5: Search Complete (Success)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads                                                                       │
│  Find and manage your prospects.                                            │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                     SUCCESS BANNER (dismissible)                        ││
│  │  ┌─────────────────────────────────────────────────────────────────┐   ││
│  │  │  ✓ Found 47 leads for "AI startups in San Francisco"       [×] │   ││
│  │  └─────────────────────────────────────────────────────────────────┘   ││
│  │                                                                         ││
│  │  ... (transitions to STATE 3: Viewing specific search)                  ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### STATE 6: Search Failed

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads                                                                       │
│  Find and manage your prospects.                                            │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         [GradientTile]                                  ││
│  │                                                                         ││
│  │                    Search couldn't complete                             ││
│  │                                                                         ││
│  │          Your criteria might be too specific, or there was              ││
│  │          an issue connecting to our data provider.                      ││
│  │                                                                         ││
│  │                [Try Again] [Modify Search] [Contact Support]            ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### STATE 7: No Results Found

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Leads › Unicorn AI companies in Antarctica                   [← All Leads] │
│  0 leads found on Dec 12, 2024                                              │
│  ─────────────────────────────────────────────────────────────────────────  │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         [GradientTile]                                  ││
│  │                                                                         ││
│  │                    No leads matched your criteria                       ││
│  │                                                                         ││
│  │             Try broadening your search or adjusting filters.            ││
│  │                                                                         ││
│  │           Examples that work well:                                      ││
│  │           • "SaaS companies in Austin with 10-50 employees"             ││
│  │           • "Marketing agencies in New York"                            ││
│  │           • "E-commerce startups that raised Series A"                  ││
│  │                                                                         ││
│  │                        [New Search]                                     ││
│  │                                                                         ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### WIZARD MODAL: New Search (3 Steps)

**Step 1: Query**
```
┌─────────────────────────────────────────────────────────────────────────────┐
│  New Lead Search                                                       [×]  │
│  ═══ ─── ───  (step 1 of 3)                                                │
│  ───────────────────────────────────────────────────────────────────────── │
│                                                                             │
│  Who are you looking for?                                                   │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │ Describe in natural language...                                     │   │
│  │                                                                     │   │
│  │ e.g. "AI startups in San Francisco with less than 50 employees"    │   │
│  │                                                                     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  Examples:                                                                  │
│  • Marketing agencies in Austin with 10-50 employees                       │
│  • SaaS companies that raised Series A in 2024                             │
│  • Freelance designers specializing in branding                            │
│                                                                             │
│  ───────────────────────────────────────────────────────────────────────── │
│                                                      [Continue →]          │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Step 2: Columns**
```
┌─────────────────────────────────────────────────────────────────────────────┐
│  New Lead Search                                                       [×]  │
│  ═══ ═══ ───  (step 2 of 3)                                                │
│  ───────────────────────────────────────────────────────────────────────── │
│                                                                             │
│  What information do you need?                                              │
│                                                                             │
│  Quick Templates                                                            │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐                           │
│  │   Sales     │ │  Research   │ │   Custom    │                           │
│  │ Prospecting │ │             │ │             │                           │
│  └─────────────┘ └─────────────┘ └─────────────┘                           │
│                                                                             │
│  Columns to include:                                                        │
│  ☑ Email (required)                                                        │
│  ☐ Phone                                                                   │
│  ☑ LinkedIn URL                                                            │
│  ☑ Website                                                                 │
│  ☐ Company Description                                                     │
│  ☐ Employee Count                                                          │
│  ☐ Location                                                                │
│  ☐ Founding Year                                                           │
│                                                                             │
│  How many leads?  [50 ▼]  (max 100)                                        │
│                                                                             │
│  ───────────────────────────────────────────────────────────────────────── │
│  [← Back]                                            [Continue →]          │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Step 3: Confirm**
```
┌─────────────────────────────────────────────────────────────────────────────┐
│  New Lead Search                                                       [×]  │
│  ═══ ═══ ═══  (step 3 of 3)                                                │
│  ───────────────────────────────────────────────────────────────────────── │
│                                                                             │
│  Review your search                                                         │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  Query                                                              │   │
│  │  AI startups in San Francisco with less than 50 employees           │   │
│  │                                                                     │   │
│  │  Columns                                                            │   │
│  │  Email, LinkedIn URL, Website                                       │   │
│  │                                                                     │   │
│  │  Max Results                                                        │   │
│  │  50 leads                                                           │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  ⚠ This uses 1 of your 2 monthly searches                          │   │
│  │    1 search remaining after this                                    │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  ───────────────────────────────────────────────────────────────────────── │
│  [← Back]                                            [Find Leads]          │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### Claude Integration (Home Chat)

**What Claude CAN do:**
```
User: "Can you help me analyze my leads?"

Claude: "I can see you have 3 lead searches:

• AI startups in SF (47 leads) — Dec 12
• Coffee suppliers Portland (23 leads) — Dec 10
• Marketing agencies Austin (31 leads) — Dec 8

What would you like to know? I can help you:
- Summarize patterns across your leads
- Suggest outreach messaging based on your #brand voice
- Identify which leads might be best fits

Just reference them with @leads in your message."
```

**What Claude CANNOT do:**
```
User: "Find me some leads for software companies"

Claude: "I can't run lead searches directly, but I can help you
think through your criteria before you search.

→ Go to Leads (/outreach/leads)

What kind of software companies are you looking for?
I can help you craft a good query:
- What industry or niche?
- What company size?
- Any geographic focus?
- What stage (startup, enterprise, etc.)?"
```

---

### Animations & Micro-Interactions

**Page Transition** (PageTransition component):
```jsx
<motion.div
  initial={{ opacity: 0, y: 8 }}
  animate={{ opacity: 1, y: 0 }}
  exit={{ opacity: 0, y: -8 }}
  transition={{ duration: 0.3, ease: "easeOut" }}
>
```

**Modal Entrance** (spring physics):
```jsx
<motion.div
  initial={{ scale: 0.95, opacity: 0 }}
  animate={{ scale: 1, opacity: 1 }}
  exit={{ scale: 0.95, opacity: 0 }}
  transition={{ type: "spring", damping: 25 }}
>
```

**Button Press** (from chat input):
```jsx
<motion.div
  animate={{ scale: isSubmitting ? 0.98 : 1 }}
  transition={{ duration: 0.15, ease: "easeOut" }}
>
```

**Conversation List Hover** (from HomeChatLibrary):
```jsx
<motion.div
  whileHover={{ backgroundColor: "rgba(0, 0, 0, 0.04)", x: 4 }}
  transition={{ duration: 0.15 }}
>
```

**Staggered List Items**:
```jsx
{items.map((item, i) => (
  <motion.div
    key={item.id}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: i * 0.05 }}
  >
    {item.content}
  </motion.div>
))}
```

**Success State**:
```jsx
<motion.div
  initial={{ scale: 0.9, opacity: 0 }}
  animate={{ scale: 1, opacity: 1 }}
  transition={{ type: "spring", stiffness: 300, damping: 20 }}
>
  <CheckCircleIcon className="w-12 h-12 text-plum" />
  <p className="text-ink mt-2">Found {count} leads!</p>
</motion.div>
```

---

### Anti-Patterns to Avoid

| ❌ Don't | ✅ Do Instead |
|----------|---------------|
| Browser-default checkboxes | Custom checkboxes with plum fill |
| Generic gray spinner | `border-silver border-t-plum animate-spin` |
| Bright blue links | `text-plum hover:underline` |
| Heavy box-shadows | `shadow-sm` or `shadow-lg` only (sparingly) |
| Zebra-striped tables | Clean bg-paper with `hover:bg-silver/10` |
| Multiple competing font sizes | Stick to text-3xl → text-lg → text-sm hierarchy |
| Cartoon illustrations | Heroicons outline style |
| "Loading..." text alone | Spinner + contextual progress text |
| Instant state changes | Always use `transition-colors` or motion |
| Modals without escape/click-outside | Always implement close affordances |
| Coming Soon without visual distinction | Use `border border-apricot/50 text-apricot` badge |

---

### Accessibility Requirements

**Focus States** (already in Button/Input):
```jsx
focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent
```

**Keyboard Navigation**:
- Wizard: Tab through fields, Enter to continue, Escape to close
- Table: Tab through rows, Enter to view details
- Modal: Focus trap inside, Escape to close

**ARIA Labels** (for icon-only buttons):
```jsx
<button aria-label="Delete lead" className="...">
  <TrashIcon className="w-4 h-4" />
</button>
```

**Reduced Motion**:
```jsx
// Respect user preference
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

<motion.div
  initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: prefersReducedMotion ? 0 : 0.3 }}
>
```

---

### Summary: Implementation Checklist for UI

Before shipping the Leads feature, verify:

- [ ] **Layout**: Uses CenteredLayout with GradientTile wrapper
- [ ] **Header**: Matches AssetsPage pattern (text-3xl, text-slate descriptions)
- [ ] **Empty states**: Both "no searches" and "no results" variants
- [ ] **Loading**: Spinner uses `border-silver border-t-plum` pattern
- [ ] **Toolbar**: Tabs in grouped container, search/sort/export on right
- [ ] **Table**: Hover reveals actions, links in text-plum
- [ ] **Wizard modal**: GlowEffect border, step indicator, proper transitions
- [ ] **Buttons**: Use Button component with correct variants
- [ ] **Colors**: Only paper, ink, plum, grape, apricot, slate, silver
- [ ] **Animations**: 0.15-0.3s durations, easeOut timing
- [ ] **Accessibility**: Focus rings, keyboard nav, ARIA labels

---

## Sources

### Exa API
- [Exa Websets Overview](https://exa.ai/websets)
- [Exa API Documentation](https://docs.exa.ai/websets/api/overview)
- [Exa Getting Started Guide](https://docs.exa.ai/websets/api/get-started)
- [Exa Create Webset API](https://docs.exa.ai/websets/api/websets/create-a-webset)
- [Exa Pricing](https://exa.ai/pricing)
- [Exa FAQ](https://docs.exa.ai/websets/faq)
- [Exa MCP Server](https://github.com/samihalawa/exa-websets-mcp)

### UI/UX Design Patterns
- [NN/G Skeleton Screens Best Practices](https://www.nngroup.com/articles/skeleton-screens/)
- [NN/G Wizard Design Guidelines](https://www.nngroup.com/articles/wizards/)
- [Wizard UI Pattern Explained](https://www.eleken.co/blog-posts/wizard-ui-pattern-explained)
- [Data Table UX Patterns](https://www.pencilandpaper.io/articles/ux-pattern-analysis-enterprise-data-tables)
- [Empty State UX Best Practices](https://www.eleken.co/blog-posts/empty-state-ux)
- [Notion UI Patterns](https://nicelydone.club/apps/notion)
- [Untitled UI Empty States](https://www.untitledui.com/components/empty-states)
