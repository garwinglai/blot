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
│   ├── api/                # API routes
│   │   ├── brand-kit/      # Brand kit CRUD
│   │   ├── chat/           # Chat AI routes (POST, streaming)
│   │   ├── conversations/  # Conversation CRUD
│   │   ├── integrations/   # OAuth & integrations
│   │   └── waitlist/       # Waitlist signup
│   └── page.jsx            # Landing page
├── components/
│   ├── ui/                 # Reusable primitives
│   ├── layout/             # Layout components (CenteredLayout, SideNavLayout)
│   └── features/           # Feature-specific components
├── lib/                    # Pure utilities
│   ├── utils/              # cn.js, withAuth.js, auth.js, typography.js, sse.js
│   └── ai/                 # AI chat system (system prompt, API calls)
├── services/               # External service clients
│   ├── database/           # Supabase clients (client.js, server.js)
│   ├── email/              # Resend email client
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
  // app/campaigns/page.jsx
  import { Campaigns } from '@/components/features/dashboard'
  export default function CampaignsPage() {
    return <Campaigns />
  }
  ```

### Components (`components/`)

**`ui/`** - Reusable primitives used everywhere
- Button, Input, Dropdown, Divider
- Chip (SelectableChip) - selectable option chips
- Icons (GoogleIcon, SyncIcon) - shared SVG icons
- AnimatedBorder - shimmer/glow border effect with variants
- GlowEffect - gradient glow background
- GradientTile - container with gradient border (opacity, hoverEffect props)
- PageTransition - Framer Motion page transitions
- Each component gets a folder with `index.js` export
- Import: `import { Button, Input, Divider, SelectableChip, GradientTile } from '@/components/ui'`

**`layout/`** - Shared layout components
- CenteredLayout - centered content with max-width
- SideNavLayout - left sidebar navigation pattern (settings, brand kit)
- Import: `import { SideNavLayout, CenteredLayout } from '@/components/layout'`

**`features/`** - Feature-specific components
- Organized by feature: `landing/`, `platform/`, `auth/`, `home/`, `settings/`, `brand/`, `ads/`, `emails/`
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
  └── emails/               # Leads, Campaigns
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
- `lib/ai/` - AI chat system (system prompt builder, Claude API calls)

### Services (`services/`)
External service integrations:

**`services/database/`** - Supabase clients
- `client.js` - Browser SSR client (`createBrowserClient`)
- `server.js` - Server SSR client (with cookies for auth)

**`services/email/`** - Resend email service
- `resend.js` - Email sending functions

**`services/integrations/`** - Third-party APIs
- `figma.js` - Figma API client

**Import pattern:**
```jsx
import { createClient } from '@/services/database/client'  // Browser
import { createClient } from '@/services/database/server'  // Server/API
import { sendWaitlistConfirmationEmail } from '@/services/email'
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
| `useEmailAuth.js` | - | Email auth actions |
| `useGoogleAuth.js` | - | Google OAuth actions |
| `useClickOutside.js` | - | Click outside detection |

**SWR Configuration (all data hooks):**
```javascript
{
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000, // 60 seconds
}
```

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

### Data (`data/`)
- Static data, configs, constants
- `navigation.js` - NAV_SECTIONS for platform nav
- `integrations.js`, `socials.js`, etc.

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

// Services
import { createClient } from '@/services/database/client'  // Browser
import { createClient } from '@/services/database/server'  // Server/API

// Auth helper (API routes only)
import { getAuthUser } from '@/lib/utils/withAuth'

// Utilities
import { cn, validateEmail, parseTypographyFromStorage } from '@/lib/utils'

// Hooks (with SWR caching)
import { useUser, useBrandKit, useFigmaIntegration } from '@/hooks'

// Data
import { NAV_SECTIONS } from '@/data/navigation'
```
