# Blot Codebase Structure

This document defines how the Blot codebase is organized. Follow these patterns for all new code.

---

## Directory Structure

```
src/
├── app/                    # Routes ONLY - thin wrappers
│   ├── (platform)/         # Route group for logged-in pages
│   │   ├── layout.jsx      # Shared platform layout (PlatformNav)
│   │   ├── home/
│   │   ├── settings/
│   │   ├── brand/kit|assets|competitors/
│   │   ├── ads/analysis|recommendations/
│   │   └── outreach/leads|campaigns/   # Lead generation (Exa)
│   ├── api/                # API routes
│   │   ├── brand-kit/      # Brand kit CRUD
│   │   ├── chat/           # Chat AI routes (POST, streaming)
│   │   ├── conversations/  # Conversation CRUD
│   │   ├── integrations/   # OAuth & integrations
│   │   ├── leads/          # Lead search & export (Exa integration)
│   │   └── waitlist/       # Waitlist signup
│   └── page.jsx            # Landing page
├── components/
│   ├── ui/                 # Reusable primitives
│   ├── layout/             # Layout components (CenteredLayout, SideNavLayout)
│   └── features/           # Feature-specific components
├── lib/                    # Pure utilities
│   ├── utils/              # cn.js, withAuth.js, auth.js, typography.js, sse.js
│   └── ai/                 # AI chat system + lead query refinement
├── services/               # External service clients
│   ├── database/           # Supabase clients (client.js, server.js)
│   ├── email/              # Resend email client
│   ├── exa/                # Exa Websets API (lead generation)
│   ├── integrations/       # Third-party APIs (Figma)
│   ├── data-context.js     # Shared user data fetching for AI context
│   └── index.js            # Barrel export
├── hooks/                  # Global React hooks (with SWR caching)
├── data/                   # Static data & config
└── middleware.js           # Route protection

public/
└── blottie/                # Blottie mascot illustrations (SVG/PNG)

supabase/                   # Root-level (NOT in src/)
├── config.toml             # Supabase CLI project config
└── migrations/             # SQL migration files
```

---

## Rules

### Routes (`app/`)
- Routes are THIN - just import and render a component
- All logic lives in `components/features/`
- Example:
  ```jsx
  // app/(platform)/outreach/leads/page.jsx
  import { LeadsPage } from '@/components/features/outreach'
  export default function LeadsRoute() {
    return <LeadsPage />
  }
  ```

### Components (`components/`)

**`ui/`** - Reusable primitives used everywhere
- Button, Input, Dropdown, Divider
- Chip (SelectableChip) - selectable option chips
- Icons (GoogleIcon, SyncIcon) - shared SVG icons
- AnimatedBorder - shimmer/glow border effect with variants
- AnimatedDots - loading indicator with animated dots
- GlowEffect - gradient glow background
- GradientTile - container with gradient border (opacity, hoverEffect props)
- PageTransition - Framer Motion page transitions
- Each component gets a folder with `index.js` export
- Import: `import { Button, Input, Divider, SelectableChip, GradientTile, AnimatedDots } from '@/components/ui'`

**CSS Glow Classes** (in `globals.css`) - Animated gradient effects:
- `.nav-glow-text` - Gradient text with shimmer animation (for nav items, headings)
- `.nav-glow-dot` - Solid gradient fill with animation (for progress dots)
- `.nav-glow-border` - Gradient border with animation (for loading states)
- `.nav-glow-bar` - Gradient underline bar
- All use `nav-glow-morph` keyframe animation (6s ease-in-out infinite)

**`layout/`** - Shared layout components
- CenteredLayout - centered content with max-width
- SideNavLayout - left sidebar navigation pattern (settings, brand kit)
- Import: `import { SideNavLayout, CenteredLayout } from '@/components/layout'`

**`features/`** - Feature-specific components
- Organized by feature: `landing/`, `platform/`, `auth/`, `home/`, `settings/`, `brand/`, `ads/`, `outreach/`
- Each feature can have sub-components in folders
- Structure:
  ```
  features/
  ├── landing/              # Public landing page
  │   ├── LandingPage.jsx
  │   ├── Hero/
  │   ├── ChatDemo/
  │   ├── FAQ/
  │   └── index.js
  ├── auth/                 # Authentication (LoginModal, etc.)
  │   ├── LoginModal/
  │   └── index.js
  ├── platform/             # Shared platform components
  │   ├── PlatformNav/      # Main navigation with dropdowns (RAF debounced scroll)
  │   └── index.js
  ├── home/                 # Home page (chat-first)
  │   ├── HomePage.jsx
  │   ├── HomeChatInput.jsx # Chat input wrapper
  │   ├── HomeChatLibrary.jsx # Conversation history sidebar
  │   ├── HomeGreeting.jsx  # Initial greeting state
  │   └── index.js
  ├── chat/                 # Chat system components
  │   ├── ChatInput/        # Main chat input
  │   │   ├── ChatInput.jsx
  │   │   ├── MentionDropdown.jsx
  │   │   ├── MentionHintButton.jsx
  │   │   ├── ModelSelector.jsx
  │   │   ├── useMentions.js
  │   │   └── index.js
  │   ├── ChatMessage/      # Message display
  │   │   ├── ChatMessage.jsx
  │   │   ├── ThinkingIndicator.jsx
  │   │   ├── parseContent.js
  │   │   └── index.js
  │   └── index.js
  ├── settings/             # Settings (lazy loaded sections)
  │   ├── SettingsPage.jsx  # Main wrapper with dynamic imports
  │   ├── AccountSection/   # User profile, password reset
  │   ├── IntegrationsSection/  # Figma, etc.
  │   ├── BillingSection/   # Plan & payment
  │   ├── components/       # Shared (SettingsField)
  │   ├── utils/            # Helpers (formatLastSynced)
  │   ├── FigmaFilePicker/
  │   ├── DisconnectModal/
  │   └── index.js
  ├── brand/                # Brand Kit & Assets
  │   ├── BrandKitPage.jsx  # Main wrapper with dynamic imports
  │   ├── BrandColorsSection/
  │   ├── TypographySection/  # Includes Google Fonts loading
  │   ├── BrandVoiceSection/
  │   ├── AssetsPage/       # Assets management
  │   │   ├── AssetsPage.jsx      # Main page (~70 lines)
  │   │   ├── AssetsToolbar.jsx   # Filter tabs, search, sort
  │   │   ├── AssetsUploadArea.jsx # Upload zone with gradient border
  │   │   ├── AssetsContent.jsx   # Loading/empty/grid states
  │   │   ├── AssetGrid.jsx       # Grid layout
  │   │   ├── AssetCard.jsx       # Individual asset card
  │   │   ├── UploadZone.jsx      # Upload button + file input
  │   │   └── index.js
  │   └── index.js
  ├── ads/                  # Ad Analysis, Recommendations
  │   └── index.js
  └── outreach/             # Lead Generation (Exa integration)
      ├── LeadsPage/        # Main leads page
      │   ├── LeadsPage.jsx       # Page wrapper with search form + table
      │   ├── LeadsEmptyState.jsx # First-time user view
      │   ├── SearchSelector.jsx  # Dropdown to switch between searches
      │   ├── SearchHeader.jsx    # Search info header (name, date, query)
      │   └── index.js
      ├── LeadsSearchForm/  # Multi-step search wizard
      │   ├── LeadsSearchForm.jsx # Expandable form container
      │   ├── QueryInput.jsx      # Step 1: Natural language query
      │   ├── ColumnsSelector.jsx # Step 2: Select enrichment columns
      │   ├── SearchSummary.jsx   # Step 3: Review & confirm
      │   ├── SearchProgress.jsx  # Progress dots with nav-glow gradient
      │   ├── StepIndicator.jsx   # Step navigation dots
      │   ├── StepContent.jsx     # Step content wrapper
      │   ├── WizardActions.jsx   # Back/Next/Submit buttons
      │   ├── CollapsedButton.jsx # Collapsed state button
      │   ├── useQueryRefinement.js # AI query refinement hook
      │   └── index.js
      ├── LeadsTable/       # Results table
      │   ├── LeadsTable.jsx      # Table with dynamic columns
      │   ├── LeadsToolbar.jsx    # Search filter + Export CSV
      │   ├── LeadsRow.jsx        # Individual row with cell rendering
      │   └── index.js
      ├── CampaignsPage.jsx # Placeholder for future campaigns
      └── index.js
  ```

### Component File Rules
- Each file does ONE thing
- If a component is > 50-80 lines, break it up
- Folder name = Main component name
- Always include `index.js` for clean exports

### Lib (`lib/`)
Pure utility functions:
- `lib/utils/cn.js` - Tailwind class merging (clsx + tailwind-merge)
- `lib/utils/auth.js` - Validation helpers (validateEmail, validatePassword)
- `lib/utils/authErrors.js` - Auth error message mapping
- `lib/utils/typography.js` - Typography parsing/formatting for storage
- `lib/utils/withAuth.js` - Server-only auth helper for API routes
- `lib/utils/sse.js` - SSE stream parsing for chat streaming
- `lib/utils/formatDate.js` - Date formatting for UI display
- `lib/utils/transformExaEnrichments.js` - Exa enrichment data transformation
- `lib/ai/` - AI chat system (system prompt builder, Claude API calls)
- `lib/ai/leads.js` - AI query refinement for lead searches

### Services (`services/`)
External service integrations:

**`services/database/`** - Supabase clients
- `client.js` - Browser SSR client (`createBrowserClient`)
- `server.js` - Server SSR client (with cookies for auth)

**`services/email/`** - Resend email service
- `resend.js` - Email sending functions

**`services/exa/`** - Exa Websets API (lead generation)
- `client.js` - Exa SDK singleton (`getExaClient`)
- `websets.js` - Webset CRUD operations (create, get, getItems, delete, cancel)
- `index.js` - Barrel export

**`services/integrations/`** - Third-party APIs
- `figma.js` - Figma API client

**Import pattern:**
```jsx
import { createClient } from '@/services/database/client'  // Browser
import { createClient } from '@/services/database/server'  // Server/API
import { sendWaitlistConfirmationEmail } from '@/services/email'
import { createWebset, getWebset, getWebsetItems } from '@/services/exa'
```

### Hooks (`hooks/`)
Global React hooks - all data hooks use SWR for caching:

| Hook | SWR Key | Purpose |
|------|---------|---------|
| `useUser.js` | `"user"` | Current user data with OAuth detection |
| `useBrandKit.js` | `"brand-kit"` | Brand kit data with auto-save |
| `useFigmaIntegration.js` | `"figma-integration"` | Figma connection state |
| `useChat.js` | `/api/conversations/{id}` | Chat messages + SSE streaming |
| `useConversations.js` | `"/api/conversations"` | Conversations list CRUD |
| `useIntegrations.js` | `"user-integrations"` | Active integrations for mentions |
| `useAssets.js` | `"user-assets"` | User assets for @ mentions |
| `useLeads.js` | `"/api/leads"` | Leads + searches + CRUD utilities |
| `useLeadSearch.js` | `"/api/leads/search/{id}"` | Poll specific search status (revalidateOnFocus: true) |
| `useEmailAuth.js` | - | Email auth actions |
| `useGoogleAuth.js` | - | Google OAuth actions |
| `useClickOutside.js` | - | Click outside detection |

**SWR Configuration (most data hooks):**
```javascript
{
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000, // 60 seconds
}
```

**Exception: `useLeadSearch`** - Uses `revalidateOnFocus: true` and `revalidateOnReconnect: true` to catch completed searches when user returns to tab. Also uses dynamic `refreshInterval` that polls every 3s while search is running.

### API Routes (`app/api/`)
- Use `getAuthUser()` from `@/lib/utils/withAuth` for auth
- Pattern:
  ```javascript
  import { getAuthUser } from "@/lib/utils/withAuth";

  export async function GET() {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });
    // ... use supabase client for queries
  }
  ```

**Leads API Routes (`app/api/leads/`):**
- `POST /search` - Create new lead search (triggers Exa webset)
- `GET /search/[id]` - Poll search status + progress
- `PATCH /search/[id]` - Rename search
- `DELETE /search/[id]` - Delete search and all leads
- `GET /` - List leads (optional `?search_id=` filter)
- `DELETE /[id]` - Delete individual lead
- `POST /refine` - AI query refinement
- `GET /export` - Export leads as CSV

### Data (`data/`)
- Static data, configs, constants
- `navigation.js` - NAV_SECTIONS for platform nav
- `leadEnrichments.js` - Enrichment templates, column definitions, label mapping
- `leadExamples.js` - Example queries for lead search form
- `integrations.js`, `socials.js`, etc.

---

## Feature: Outreach (Exa Integration)

Lead generation powered by Exa Websets API.

### Architecture
```
User Query → AI Refinement (Claude) → Exa Webset → Poll Status → Store Results
```

### Key Files
- **Services:** `src/services/exa/` - Exa API client
- **AI:** `src/lib/ai/leads.js` - Query refinement with Claude
- **Data:** `src/data/leadEnrichments.js` - Enrichment config + `getShortLabel()`
- **Hooks:** `useLeads.js`, `useLeadSearch.js`
- **Components:** `src/components/features/outreach/`

### Enrichment Templates
Pre-configured column sets in `leadEnrichments.js`:
- **Basic Contact:** Email, Phone, Website, Location
- **Full Outreach:** Email, Phone, Website, LinkedIn, Location, Description
- **Research:** Email, Website, Description, Industry, Size, Location
- **Social & PR:** Email, Website, LinkedIn, Twitter, Description

### Data Flow
1. User enters natural language query
2. AI refines query for better Exa results
3. User selects enrichment columns (template or custom)
4. API creates Exa webset with enrichments
5. Frontend polls for completion (3-second intervals)
6. Results stored in `leads` table with `enrichments` JSONB
7. Table displays dynamic columns based on search config
8. Export generates CSV with matching column headers

---

## Performance Patterns

### Lazy Loading (Settings & Brand Kit)
Use `next/dynamic` to load sections on-demand:
```jsx
import dynamic from "next/dynamic";

const AccountSection = dynamic(
  () => import("./AccountSection").then((m) => m.AccountSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);

// For modals (no SSR needed):
const Modal = dynamic(
  () => import("./Modal").then((m) => m.Modal),
  { ssr: false }
);
```

### RAF Scroll Debounce
For scroll listeners, use requestAnimationFrame:
```jsx
useEffect(() => {
  let ticking = false;
  const handleScroll = () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        setIsScrolled(window.scrollY > 0);
        ticking = false;
      });
      ticking = true;
    }
  };
  window.addEventListener("scroll", handleScroll, { passive: true });
  return () => window.removeEventListener("scroll", handleScroll);
}, []);
```

### SWR Caching
All data hooks use SWR for instant data on revisit:
```jsx
import useSWR from "swr";

const { data, error, isLoading, mutate } = useSWR("cache-key", fetcher, {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000,
});
```

### Framer Motion Transitions
Use `AnimatePresence` for smooth enter/exit animations when content changes:
```jsx
import { motion, AnimatePresence } from "framer-motion";

<AnimatePresence mode="wait">
  <motion.div
    key={uniqueKey}  // Important: triggers animation on key change
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.2 }}
  >
    {content}
  </motion.div>
</AnimatePresence>
```
Used in: LeadsPage (table content transitions), SearchProgress (progress states)

---

## Quick Reference

| Need to... | Go to... |
|------------|----------|
| Add a new page | `app/` (wrapper) + `components/features/` (UI) |
| Add reusable UI element | `components/ui/` |
| Add feature-specific UI | `components/features/[feature]/` |
| Add external service | `services/` |
| Add React hook | `hooks/` |
| Add static data/config | `data/` |
| Add utility function | `lib/utils/` |

---

## Naming Conventions

- **Folders**: PascalCase for components (`ChatDemo/`), lowercase for non-components (`api/`, `utils/`)
- **Component files**: PascalCase (`ChatDemo.jsx`, `HeroBackground.jsx`)
- **Non-component files**: camelCase (`formatDate.js`, `waitlist.js`)
- **Index files**: Always `index.js` (lowercase)

---

## Import Patterns

```jsx
// UI components
import { Button, Input, Dropdown, Divider, SelectableChip } from '@/components/ui'
import { GoogleIcon, SyncIcon, AnimatedBorder, GlowEffect } from '@/components/ui'

// Layout components
import { SideNavLayout, CenteredLayout } from '@/components/layout'

// Feature components
import { LandingPage } from '@/components/features/landing'
import { SettingsPage } from '@/components/features/settings'
import { LeadsPage, LeadsSearchForm, LeadsTable } from '@/components/features/outreach'

// Services
import { createClient } from '@/services/database/client'  // Browser
import { createClient } from '@/services/database/server'  // Server/API
import { createWebset, getWebset, getWebsetItems } from '@/services/exa'

// Auth helper (API routes only)
import { getAuthUser } from '@/lib/utils/withAuth'

// Utilities
import { cn, validateEmail, parseTypographyFromStorage, formatDate } from '@/lib/utils'
import { transformExaItemsToLeads } from '@/lib/utils'  // For API routes

// Hooks (with SWR caching)
import { useUser, useBrandKit, useFigmaIntegration, useLeads, useLeadSearch } from '@/hooks'

// Data
import { NAV_SECTIONS } from '@/data/navigation'
import { ALL_ENRICHMENTS, ENRICHMENT_TEMPLATES, getShortLabel } from '@/data/leadEnrichments'
```
