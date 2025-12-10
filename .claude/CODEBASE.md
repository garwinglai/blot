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
├── lib/                    # Pure utilities (no external deps)
│   └── utils/              # cn.js, formatters, helpers
├── services/               # External service clients
│   ├── database/           # Supabase clients (see below)
│   └── email/              # Resend email client
├── hooks/                  # Global React hooks
├── data/                   # Static data & config
└── middleware.js           # Route protection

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
- Organized by feature: `landing/`, `platform/`, `auth/`, `home/`, `settings/`, `brand/`, `ads/`, `emails/`
- Each feature can have sub-components in folders
- Structure:
  ```
  features/
  ├── landing/              # Public landing page
  │   ├── LandingPage.jsx
  │   ├── Hero/
  │   └── index.js
  ├── auth/                 # Authentication (LoginModal, etc.)
  │   ├── LoginModal/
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
  │   └── index.js
  ├── ads/                  # Ad Analysis, Generator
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
- Pure utility functions with no external dependencies
- `lib/utils/cn.js` - Tailwind class merging (clsx + tailwind-merge)
- `lib/utils/` - formatters, helpers, pure functions

### Services (`services/`)
External service integrations:

**`services/database/`** - Supabase clients
- `supabase.js` - Direct client (simple queries, no auth)
- `client.js` - Browser SSR client (`createBrowserClient`)
- `server.js` - Server SSR client (with cookies for auth)

**`services/email/`** - Resend email service
- `resend.js` - Email sending functions

**Import pattern:**
```jsx
import { supabase, createBrowserClient, createServerClient } from '@/services'
import { sendWaitlistConfirmationEmail } from '@/services'
```

### AI Agents (future: `lib/agents/`)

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
| Add external service | `services/` |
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

// Services
import { supabase, createBrowserClient } from '@/services'
import { sendWaitlistConfirmationEmail } from '@/services'

// Agents (future)
import { onboardingAgent } from '@/lib/agents/domains/onboarding'

// Hooks
import { useClickOutside } from '@/hooks/useClickOutside'

// Data
import { integrations } from '@/data/integrations'
```