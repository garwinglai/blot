# Blot

Your companion for serious growth. AI-powered marketing platform.

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Database**: Supabase (PostgreSQL)
- **AI**: LangGraph + OpenAI
- **Styling**: Tailwind CSS 4
- **Email**: Resend
- **Payments**: Stripe
- **Data Caching**: SWR
- **Deployment**: Vercel

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Project Structure

```
src/
├── app/
│   ├── page.jsx            # Landing page route
│   ├── (platform)/         # Logged-in routes (home, settings, brand, etc.)
│   ├── api/                # API routes (brand-kit, integrations, waitlist)
│   └── layout.jsx          # Root layout
│
├── components/
│   ├── ui/                 # Reusable primitives
│   │   ├── Button/
│   │   ├── Input/
│   │   ├── Dropdown/
│   │   ├── Divider/
│   │   ├── Chip/           # SelectableChip
│   │   ├── Icons/          # GoogleIcon, SyncIcon
│   │   ├── AnimatedBorder/ # Shimmer border effect
│   │   ├── GlowEffect/
│   │   └── PageTransition/
│   │
│   ├── layout/             # Layout components
│   │   ├── CenteredLayout.jsx
│   │   └── SideNavLayout.jsx
│   │
│   └── features/           # Feature-specific components
│       ├── landing/        # Landing page (Hero, ChatDemo, FAQ, etc.)
│       ├── auth/           # Authentication (LoginModal)
│       ├── platform/       # Shared platform (PlatformNav)
│       ├── home/           # Home page (HomePage, HomeChatInput)
│       ├── settings/       # Settings (Account, Integrations, Billing sections)
│       ├── brand/          # Brand Kit, Colors, Typography, Voice
│       ├── ads/            # Ad Analysis, Recommendations
│       └── emails/         # Email campaigns, Leads
│
├── services/
│   ├── database/           # Supabase clients (client.js, server.js)
│   ├── email/              # Resend email service
│   └── integrations/       # Third-party APIs (Figma)
│
├── lib/utils/              # Pure utilities
│   ├── cn.js               # Tailwind class merging
│   ├── auth.js             # Validation helpers
│   ├── authErrors.js       # Auth error messages
│   ├── typography.js       # Typography parsing/formatting
│   └── withAuth.js         # Server-only auth helper
│
├── hooks/                  # React hooks with SWR caching
│   ├── useUser.js          # User data (SWR cached)
│   ├── useBrandKit.js      # Brand kit CRUD (SWR cached)
│   ├── useFigmaIntegration.js  # Figma state (SWR cached)
│   ├── useEmailAuth.js
│   ├── useGoogleAuth.js
│   └── useClickOutside.js
│
├── data/                   # Static data & config
└── middleware.js           # Route protection

public/
├── blottie/                # Character illustrations
├── favicon/                # Favicons
├── fonts/                  # GT Walsheim
├── integrations/           # Integration logos
├── logo/                   # Brand logos
└── textures/               # Background textures
```

See [.claude/CODEBASE.md](.claude/CODEBASE.md) for detailed patterns and [.claude/SCHEMA.md](.claude/SCHEMA.md) for database schema.

## Key Patterns

### Barrel exports
```js
// Component folder structure
Hero/
├── Hero.jsx
├── HeroBackground.jsx
└── index.js              // export { default as Hero } from "./Hero"
```

### UI components
```jsx
import { Button, Input, Dropdown, Divider, SelectableChip } from "@/components/ui"
import { GoogleIcon, SyncIcon, AnimatedBorder, GlowEffect } from "@/components/ui"
```

### Layout components
```jsx
import { SideNavLayout, CenteredLayout } from "@/components/layout"
```

### Hooks (with SWR caching)
```jsx
import { useUser, useBrandKit, useFigmaIntegration } from "@/hooks"

// All data hooks use SWR for:
// - Instant data on revisit (cached)
// - 60-second deduping interval
// - No refetch on focus/reconnect
```

### Services
```jsx
import { createClient } from "@/services/database/client"  // Browser
import { createClient } from "@/services/database/server"  // Server/API
```

### Auth helper (API routes)
```jsx
import { getAuthUser } from "@/lib/utils/withAuth"

export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });
  // ...
}
```

### Lazy loading (Settings & Brand Kit pages)
```jsx
import dynamic from "next/dynamic";

const Section = dynamic(
  () => import("./Section").then((m) => m.Section),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
```

## Performance Optimizations

- **RAF scroll debounce**: PlatformNav uses requestAnimationFrame for smooth scrolling
- **Lazy loading**: Settings and Brand Kit pages load sections on-demand
- **SWR caching**: User, Brand Kit, and Figma data cached for instant revisits
- **Google Fonts**: Only loaded when Typography section is active

## Scripts

```bash
npm run dev       # Development server
npm run build     # Production build
npm run lint      # Run ESLint
```

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
PAGE_PASS_SECRET=
OPENAI_API_KEY=
RESEND_API_KEY=
STRIPE_SECRET_KEY=
FIGMA_CLIENT_ID=
FIGMA_CLIENT_SECRET=
```

## Deployment

Push to `master` to deploy on Vercel.
