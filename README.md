# Blot

An AI creative strategist and media buyer for owner-operators running their own Meta ads. Blot plans campaigns, makes the creative, launches with approval, and reads the results.

Architecture, conventions and product guidance live in [CLAUDE.md](CLAUDE.md).

## Stack

Next.js 15 (App Router), React 19, Tailwind CSS 4, Supabase, Vercel AI SDK 6 (Claude, OpenAI and Gemini models), Fal.ai, Meta Marketing API, Stripe, Resend. Deployed on Vercel.

## Getting started

```bash
npm install
npm run dev          # https://localhost:3000 (experimental HTTPS)
```

Environment variables go in `.env.local`. The list is in CLAUDE.md.

## Commands

```bash
npm run build        # Production build
npm run lint         # ESLint
npm test             # Vitest, one shot
npm run test:watch   # Vitest, watch mode
npm run eval         # Plan-quality evals against live models (costs money)
```

Operational one-off scripts are in `scripts/`. Database migrations are in `supabase/migrations/`.

## Deployment

Push to `master` to deploy on Vercel.
