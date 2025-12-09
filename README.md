# Blot

Your companion for serious growth. AI-powered marketing platform.

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Database**: Supabase (PostgreSQL)
- **AI**: LangGraph + OpenAI
- **Styling**: Tailwind CSS 4
- **Email**: Resend
- **Payments**: Stripe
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
│   ├── layout.jsx          # Root layout
│   └── api/waitlist/       # Waitlist API
│
├── components/
│   ├── ui/                 # Reusable primitives
│   │   ├── Button/
│   │   ├── Input/
│   │   └── Dropdown/
│   │
│   ├── features/landing/   # Landing page components
│   │   ├── TopNav/
│   │   ├── Hero/
│   │   ├── ChatDemo/
│   │   ├── Capabilities/
│   │   ├── HowItWorks/
│   │   ├── FAQ/
│   │   ├── CTA/
│   │   ├── Footer/
│   │   └── WaitlistModal/
│   │
│   └── layout/             # Layout components
│
├── services/
│   ├── database/           # Supabase clients
│   │   ├── supabase.js     # Main client
│   │   ├── client.js       # Browser client (SSR)
│   │   └── server.js       # Server client (SSR)
│   └── email/
│       └── resend.js       # Email service
│
├── hooks/                  # React hooks
├── content/                # Static content & config
└── middleware.js           # Route handling

public/
├── blottie/                # Character illustrations
├── favicon/                # Favicons
├── fonts/                  # GT Walsheim
├── integrations/           # Integration logos
├── logo/                   # Brand logos
└── textures/               # Background textures
```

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
import { Button, Input, Modal } from "@/components/ui"
```

### Services
```jsx
import { supabase, sendWaitlistConfirmationEmail } from "@/services"
```

### Content & config
```jsx
import { CONFIG, CAPABILITIES } from "@/content"
```

## Scripts

```bash
npm run dev       # Development server
npm run build     # Production build
npm run lint      # Run ESLint
```

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
OPENAI_API_KEY=
RESEND_API_KEY=
STRIPE_SECRET_KEY=
```

## Deployment

Push to `master` to deploy on Vercel.