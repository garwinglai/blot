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
│   │   └── emails/leads|campaigns/
│   └── page.jsx            # Landing page
├── components/
│   ├── ui/                 # Reusable primitives (Button, Input, Modal)
│   └── features/           # Feature-specific components
├── lib/                    # Non-React business logic
│   ├── api/                # API helper functions
│   ├── utils/              # Pure utility functions
│   └── agents/             # LangGraph AI system
├── hooks/                  # Global React hooks
├── data/                   # Static data & config
└── middleware.js           # Route protection
```

---

## Rules

### Routes (`app/`)
- Routes are THIN - just import and render a component
- All logic lives in `components/features/`
- Example:
  ```jsx
  // app/campaigns/page.jsx
  import { Campaigns } from '@/components/features/dashboard'
  export default function CampaignsPage() {
    return <Campaigns />
  }
  ```

### Components (`components/`)

**`ui/`** - Reusable primitives used everywhere
- Button, Input, Modal, Dropdown, etc.
- Each component gets a folder with `index.js` export
- Import: `import { Button, Modal } from '@/components/ui'`

**`features/`** - Feature-specific components
- Organized by feature: `landing/`, `platform/`, `home/`, `settings/`, `brand/`, `ads/`, `emails/`
- Each feature can have sub-components in folders
- Structure:
  ```
  features/
  ├── landing/              # Public landing page
  │   ├── LandingPage.jsx
  │   ├── Hero/
  │   └── index.js
  ├── platform/             # Shared platform components
  │   ├── PlatformNav/      # Main navigation with dropdowns
  │   ├── layouts/          # CenteredLayout, SideNavLayout
  │   └── index.js
  ├── home/                 # Home page (chat-first)
  │   ├── HomePage.jsx
  │   └── index.js
  ├── settings/             # Settings (left nav + content)
  │   ├── SettingsPage.jsx
  │   └── index.js
  ├── brand/                # Brand Kit, Assets, Competitors
  │   ├── BrandKitPage.jsx
  │   ├── AssetsPage.jsx
  │   ├── CompetitorsPage.jsx
  │   └── index.js
  ├── ads/                  # Ad Analysis, Recommendations
  │   └── index.js
  └── emails/               # Leads, Campaigns
      └── index.js
  ```

### Component File Rules
- Each file does ONE thing
- If a component is > 50-80 lines, break it up
- Folder name = Main component name
- Always include `index.js` for clean exports

### Lib (`lib/`)

**`lib/supabase.js`** - Client setup
**`lib/email.js`** - Email client
**`lib/api/`** - Functions that call APIs
  - `waitlist.js`, `campaigns.js`, `integrations.js`
  - Components call these, not Supabase directly
**`lib/utils/`** - Pure utility functions

### AI Agents (`lib/agents/`)

```
agents/
├── core/           # Shared infrastructure (LLM config, token tracking)
├── nodes/          # Reusable AI building blocks
├── states/         # Data schemas per workflow
├── graphs/         # Reusable workflow templates
└── domains/        # Specialized agents (one per feature)
```

**Each domain has 4 files:**
```
domains/onboarding/
├── agent.js        # Graph definition - wires nodes together
├── prompts.js      # System prompts, personality
├── tools.js        # Actions the agent can take
└── index.js        # Export
```

### Hooks (`hooks/`)
- Global React hooks used across features
- `useClickOutside.js`, `useAuth.js`, etc.

### Data (`data/`)
- Static data, configs, constants
- `integrations.js`, `socials.js`, etc.

---

## Quick Reference

| Need to... | Go to... |
|------------|----------|
| Add a new page | `app/` (wrapper) + `components/features/` (UI) |
| Add reusable UI element | `components/ui/` |
| Add feature-specific UI | `components/features/[feature]/` |
| Add API integration | `lib/api/` |
| Add new AI agent | `lib/agents/domains/` |
| Add shared AI logic | `lib/agents/core/` or `nodes/` |
| Add React hook | `hooks/` |
| Add static data/config | `data/` |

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
import { Button, Modal, Input } from '@/components/ui'

// Feature components
import { LandingPage } from '@/components/features/landing'
import { Campaigns } from '@/components/features/dashboard'

// API functions
import { addToWaitlist } from '@/lib/api/waitlist'

// Agents
import { onboardingAgent } from '@/lib/agents/domains/onboarding'

// Hooks
import { useClickOutside } from '@/hooks/useClickOutside'

// Data
import { integrations } from '@/data/integrations'
```