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

**UI Patterns** (from Assets page):
- Grid/table display with filtering and sorting
- Upload/import functionality
- Inline editing and deletion
- Search and filter toolbar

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

### Phase 1: Backend Setup
- [ ] Add `exa-js` package to dependencies
- [ ] Add `EXA_API_KEY` to `.env.local`
- [ ] Create `src/services/exa/` service layer
- [ ] Create database migration for `lead_searches` and `leads` tables
- [ ] Apply migration to Supabase

### Phase 2: API Routes
- [ ] `POST /api/leads/search` - Create new lead search
- [ ] `GET /api/leads/search/[id]` - Poll search status
- [ ] `GET /api/leads` - List user's leads (with search_id filter)
- [ ] `DELETE /api/leads/[id]` - Delete individual lead
- [ ] `DELETE /api/leads/search/[id]` - Delete entire search
- [ ] `GET /api/leads/export` - Export leads as CSV/JSON

### Phase 3: UI Components
- [ ] `LeadsPage.jsx` - Main container with state management
- [ ] `LeadsEmptyState.jsx` - First-time user view
- [ ] `LeadsSearchWizard.jsx` - Multi-step search creation
- [ ] `LeadsTemplateSelector.jsx` - Template/column picker
- [ ] `LeadsProgress.jsx` - Search in-progress state
- [ ] `LeadsTable.jsx` - Results table with dynamic columns
- [ ] `LeadsToolbar.jsx` - Filter, sort, export actions
- [ ] `useLeads.js` - SWR hook for leads data
- [ ] `useLeadSearch.js` - Hook for search creation/polling

### Phase 4: Claude Integration
- [ ] Update system prompt to mention Leads feature
- [ ] Add context building for `@leads` mention (future)

### Phase 5: Usage Tracking (Future)
- [ ] Track searches per user per month
- [ ] Integrate with subscription plan limits
- [ ] Add Stripe metered billing for extra searches

### Phase 6: Navigation Rename
- [ ] Rename `src/app/(platform)/emails/` → `src/app/(platform)/outreach/`
- [ ] Rename `src/components/features/emails/` → `src/components/features/outreach/`
- [ ] Update navigation labels

---

## Part 8: Files to Create/Modify

### New Files
```
src/services/exa/
├── client.js              # Exa SDK init
├── websets.js             # Webset CRUD operations
└── index.js               # Exports

src/app/api/leads/
├── route.js               # GET leads list
├── [id]/route.js          # DELETE single lead
├── search/route.js        # POST create search
├── search/[id]/route.js   # GET search status, DELETE search
└── export/route.js        # GET export CSV/JSON

src/components/features/outreach/
├── LeadsPage.jsx          # REPLACE existing placeholder
├── LeadsEmptyState.jsx    # Empty state component
├── LeadsSearchWizard.jsx  # Multi-step wizard
├── LeadsTemplateSelector.jsx
├── LeadsProgress.jsx      # Loading/progress view
├── LeadsTable.jsx         # Results table
├── LeadsToolbar.jsx       # Actions bar
└── LeadsRow.jsx           # Individual table row

src/hooks/
├── useLeads.js            # Leads data hook
└── useLeadSearch.js       # Search management hook

supabase/migrations/
└── XXXXXX_create_leads_tables.sql
```

### Modified Files
```
src/lib/ai/prompts.js      # Add Leads awareness to Claude
package.json               # Add exa-js
.env.local                 # Add EXA_API_KEY
```

---

## Part 9: UI/UX Design Guidelines

> **Goal**: Keep the Leads feature feeling like native Blot—calm, slightly playful, never generic or "plugged in."

### Design Philosophy: Figma + Notion Influence

**From Figma:**
- Visual restraint: neutral palettes, minimal shadows, generous whitespace
- Typography as identity: precise letter-spacing, meaningful size hierarchy
- Micro-interactions: 160ms transitions, smooth hover states, subtle transforms
- Sophisticated progress indicators over generic spinners

**From Notion:**
- "Hide complexity until needed" — powerful controls revealed progressively
- Monochrome illustrations that blend into interface (not cartoonish)
- Calm empty states with short, unobtrusive messaging
- Everything feels manipulable (hover hints, drag affordances)

### Blot's Existing Design Language

**Colors** (use these, don't introduce new ones):
- `paper` (#faf8f5) — warm cream background
- `ink` (#2a2a2e) — primary text
- `plum` (#795da5) — primary brand/actions
- `grape` (#bba8cF) — soft secondary
- `apricot` (#F4A798) — warm accent
- `slate` (#7d8791) — secondary text
- `silver` (#b0b7bf) — borders, subtle backgrounds

**Animation Timing:**
- Quick micro-interactions: 150ms ease-out
- Moderate transitions: 300ms ease-out
- Breathing/pulsing: 2.5-5s ease-in-out infinite
- Scale transforms for tactile feedback: `active:scale-95`

**Border Radius Convention:**
- `rounded-md` (6px) — buttons, inputs
- `rounded-lg` (8px) — cards
- `rounded-xl` (12px) — larger containers
- `rounded-full` — circular elements

---

### Component-Specific Guidelines

#### 1. Empty State (First-Time User)

**DO:**
- Simple, warm illustration OR subtle icon (not a cartoon character)
- Short headline: "Find your next leads"
- One-line description in `text-slate`
- Single prominent CTA button in `bg-plum`
- Generous whitespace (`py-16` or more)

**DON'T:**
- Generic "No data" messaging
- Multiple CTAs competing for attention
- Heavy illustrations that feel out-of-place

**Blot Pattern** (from AssetsContent.jsx):
```jsx
<div className="flex flex-col items-center justify-center py-16 text-center">
  <p className="text-slate">No leads yet</p>
  <p className="text-sm text-slate/60 mt-1">
    Describe who you're looking for and we'll find them
  </p>
  <Button variant="primary" className="mt-4">New Search</Button>
</div>
```

#### 2. Loading/Progress States

**For searches (2-60+ seconds):**
- Use a **custom progress indicator**, not a generic spinner
- Show actual progress: "Found 16 of ~50 leads"
- Use Blot's gradient animation (plum → grape) like ThinkingIndicator
- Allow user to leave page with reassurance

**Custom Progress Bar (Blot-style):**
```jsx
<motion.div
  className="h-1 rounded-full bg-silver/30 overflow-hidden"
>
  <motion.div
    className="h-full rounded-full"
    style={{
      background: "linear-gradient(90deg, #795da5 0%, #bba8cF 100%)",
    }}
    animate={{ width: `${progress}%` }}
    transition={{ duration: 0.3, ease: "easeOut" }}
  />
</motion.div>
```

**Skeleton Loading (if needed for table):**
- Use subtle pulse animation, NOT shimmer (too flashy)
- Match the exact layout of final content
- Light gray boxes: `bg-silver/30` with `animate-pulse`
- Duration: only use if load time is 1-10 seconds

**DON'T:**
- Use browser-default spinners
- Use bright colored loading bars
- Show nothing during async operations

#### 3. Multi-Step Wizard (Search Creation)

**Structure:**
- 3 steps max: Query → Columns → Confirm
- Clear step indicator at top (not numbered, use subtle dots or line)
- Each step is self-contained with all needed context
- Back button always available
- Progress feels lightweight, not bureaucratic

**Step Indicator (Blot-style):**
```jsx
<div className="flex items-center justify-center gap-2 mb-8">
  {steps.map((step, i) => (
    <div
      key={i}
      className={`
        w-2 h-2 rounded-full transition-all duration-300
        ${i === current ? 'bg-plum w-6' : i < current ? 'bg-plum' : 'bg-silver'}
      `}
    />
  ))}
</div>
```

**Navigation Buttons:**
- "Back" as ghost/outline: `variant="ghost"` or `variant="outline"`
- "Continue/Next" as primary: `variant="primary"` (bg-plum)
- Final action more prominent: slightly larger or with icon

**Transition Between Steps:**
```jsx
<motion.div
  key={currentStep}
  initial={{ opacity: 0, x: 20 }}
  animate={{ opacity: 1, x: 0 }}
  exit={{ opacity: 0, x: -20 }}
  transition={{ duration: 0.2 }}
>
  {stepContent}
</motion.div>
```

#### 4. Template/Column Selector

**Template Cards:**
- Use existing card pattern from AssetsPage
- Hover state: `hover:border-slate hover:shadow-sm`
- Selected state: `border-plum bg-plum/5`
- Subtle icon for each template (Heroicons outline)

**Checkbox List for Columns:**
- Custom checkboxes using Blot colors, not browser defaults
- Checked: `bg-plum border-plum` with white checkmark
- Unchecked: `border-silver bg-paper`
- Disabled (email always on): `bg-plum/50 cursor-not-allowed`

**Custom Checkbox:**
```jsx
<label className="flex items-center gap-3 cursor-pointer group">
  <div className={`
    w-5 h-5 rounded border-2 flex items-center justify-center transition-all
    ${checked
      ? 'bg-plum border-plum'
      : 'border-silver group-hover:border-slate'
    }
    ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
  `}>
    {checked && <CheckIcon className="w-3 h-3 text-paper" />}
  </div>
  <span className="text-sm text-ink">{label}</span>
</label>
```

#### 5. Results Table

**Table Philosophy:**
- Clean, minimal — no zebra stripes (hard to manage with hover states)
- Subtle borders: `border-silver/50`
- Generous padding: `px-4 py-3` per cell
- Fixed header on scroll

**Row Hover States:**
- Background: `hover:bg-silver/20` (subtle, not stark)
- Reveal action buttons on hover (like AssetCard pattern)
- Instant hover, 150ms transition out

**Row Actions (Hover-Revealed):**
```jsx
<tr className="group border-b border-silver/30 hover:bg-silver/10 transition-colors">
  <td>...</td>
  <td>...</td>
  <td className="text-right">
    <div className="opacity-0 group-hover:opacity-100 transition-opacity">
      <button className="p-1 text-slate hover:text-ink">
        <TrashIcon className="w-4 h-4" />
      </button>
    </div>
  </td>
</tr>
```

**Column Headers:**
- `text-xs font-medium text-slate uppercase tracking-wide`
- Sortable columns: show chevron on hover, filled when active

**Email/URL Cells:**
- Truncate with ellipsis: `truncate max-w-[200px]`
- Copy button on hover (subtle, right-aligned within cell)
- Links in `text-plum hover:underline`

**Empty Table State:**
- If search completed with 0 results: helpful message
- "No leads matched your criteria. Try broadening your search."
- Button to start new search

#### 6. Confirmation Modal/Step

**Usage Tracking Display:**
```jsx
<div className="bg-silver/20 border border-silver/30 rounded-lg px-4 py-3">
  <p className="text-sm text-ink">
    This uses <span className="font-medium">1 of 2</span> monthly searches
  </p>
  <p className="text-xs text-slate mt-1">1 remaining after this</p>
</div>
```

**Final CTA:**
- More prominent than other buttons
- Consider icon: magnifying glass or sparkle
- Slight scale on hover: `hover:scale-[1.02]`

#### 7. Export Dropdown

**Follow existing Dropdown pattern:**
- Positioned below button with `mt-2`
- `bg-paper border border-silver/30 rounded-lg shadow-lg`
- Items: `px-4 py-2 text-sm hover:bg-silver/10`
- Icons left-aligned: CSV icon, JSON icon

#### 8. Toolbar (Filter/Sort/Export)

**Match AssetsToolbar pattern:**
- Flex row with gap-4
- Search input with magnifying glass icon (left)
- Sort dropdown (right)
- Export button (right)
- Responsive: stack on mobile

---

### Animations & Micro-Interactions

**Button Press:**
```jsx
className="active:scale-95 transition-transform"
```

**Card Selection:**
```jsx
<motion.div
  whileHover={{ y: -2 }}
  whileTap={{ scale: 0.98 }}
  transition={{ duration: 0.15 }}
/>
```

**Fade In List Items (stagger):**
```jsx
<motion.div
  initial={{ opacity: 0, y: 8 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ delay: index * 0.05 }}
/>
```

**Success State (search complete):**
```jsx
<motion.div
  initial={{ scale: 0.9, opacity: 0 }}
  animate={{ scale: 1, opacity: 1 }}
  transition={{ type: "spring", stiffness: 300, damping: 20 }}
>
  <CheckCircleIcon className="w-12 h-12 text-plum" />
</motion.div>
```

---

### Things to Avoid (Anti-Patterns)

| Don't | Do Instead |
|-------|------------|
| Browser-default checkboxes | Custom styled checkboxes in Blot colors |
| Generic gray spinner | Gradient progress bar or ThinkingIndicator |
| Bright blue links | Links in `text-plum` |
| Heavy drop shadows | Subtle `shadow-sm` or `shadow-lg` only |
| Zebra-striped tables | Clean white with hover highlight |
| Multiple font sizes competing | Stick to established hierarchy |
| Cartoon illustrations | Subtle icons or abstract shapes |
| "Loading..." text alone | Progress context + visual indicator |
| Instant state changes | Always transition (150-300ms) |

---

### Accessibility Considerations

- Focus states: use `focus:ring-2 focus:ring-plum` (already in system)
- Keyboard navigation for wizard steps (Tab, Enter, Escape)
- ARIA labels for icon-only buttons
- Color contrast: plum on paper passes WCAG AA
- Reduce motion: respect `prefers-reduced-motion`

---

### Summary: The Blot Feel

When implementing the Leads feature, ask:

1. **Does this feel native?** Like it was always part of Blot, not bolted on
2. **Is it calm?** Not demanding attention, not flashy
3. **Is it warm?** The cream/plum palette should feel inviting
4. **Is it sophisticated?** Subtle animations, thoughtful spacing
5. **Does it reveal complexity progressively?** Simple by default, powerful on demand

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
