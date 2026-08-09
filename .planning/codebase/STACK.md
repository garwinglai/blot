# Technology Stack

**Analysis Date:** 2025-03-03

## Languages

**Primary:**
- JavaScript (Node.js) - API routes, services, utilities, tools
- JSX/React - UI components, pages
- CSS - Tailwind CSS 4 (utility-first framework)
- SQL - Supabase migrations in `supabase/migrations/`

**Secondary:**
- Python - Not used in core codebase
- TypeScript - Not configured (JSDoc types used instead)

## Runtime

**Environment:**
- Node.js (version specified in `.nvmrc`)
- Next.js 15.5.7 (App Router)

**Package Manager:**
- npm
- Lockfile: `package-lock.json` (implied, confirmed via npm scripts)

## Frameworks

**Core:**
- **Next.js 15.5.7** - Full-stack React framework with App Router, API routes, middleware
- **React 19.2.4** - UI component library
- **Tailwind CSS 4** - Utility-first CSS framework with PostCSS integration (`@tailwindcss/postcss`)

**AI/Reasoning:**
- **Vercel AI SDK 6.0.77** - Universal SDK for LLM streaming and structured outputs (`ai` package)
- **@ai-sdk/anthropic 3.0.38** - Claude model access (direct SDK)
- **@ai-sdk/openai 3.0.26** - OpenAI model integration
- **@ai-sdk/google 3.0.22** - Google Gemini model integration
- **@openrouter/ai-sdk-provider 2.1.1** - OpenRouter proxy for multi-provider fallback chains

**Image Generation & Processing:**
- **@fal-ai/client 1.8.1** - Fal.ai image generation (Flux models)
- **sharp 3.x** - Server-side image processing (color grading, pixel manipulation in `src/lib/ads/pipeline/cohesion/`)
- **canvas 3.2.1** - Node.js canvas for image rendering
- **konva 10.0.12** - 2D canvas library
- **react-konva 19.2.1** - React bindings for Konva

**Data & State Management:**
- **swr 2.3.7** - Data fetching and caching library (hooks in `src/hooks/`)
- **framer-motion 12.23.25** - Animation library
- **motion 12.23.25** - Motion primitives
- **react-markdown 10.1.0** - Markdown rendering in chat messages
- **react-colorful 5.6.1** - Color picker component
- **nearest-color 0.4.4** - Color name matching utility
- **color-name-list 14.7.0** - Comprehensive color name database

**Drag & Drop:**
- **@dnd-kit/core 6.3.1** - Headless drag-and-drop library
- **@dnd-kit/sortable 10.0.0** - Sortable plugin
- **@dnd-kit/utilities 3.2.2** - Helper utilities

**Web Scraping & Search:**
- **@mendable/firecrawl-js 4.10.0** - Web scraping with LLM-friendly output
- **exa-js 2.0.11** - Neural search API
- **@tavily/core 0.7.2** - Web search API for real-time information retrieval

**AI Orchestration:**
- **@langchain/langgraph 1.0.4** - State machine framework for multi-step AI workflows (potential use for future agent orchestration)

**Database:**
- **@supabase/supabase-js 2.58.0** - Supabase JS client for browser
- **@supabase/ssr 0.7.0** - Supabase SSR utilities for Next.js middleware and server components

**Email:**
- **resend 6.5.2** - Email delivery service

**Payments (Installed but unused in current implementation):**
- **stripe 19.3.0** - Payment processing SDK (in dependencies but not actively integrated)

**UI Icons:**
- **@heroicons/react 2.2.0** - Hero Icons icon library

**Monitoring & Analytics:**
- **@vercel/analytics 1.5.0** - Vercel Web Analytics
- **@vercel/speed-insights 1.2.0** - Vercel Speed Insights

**Auth:**
- **@types/google.accounts 0.0.18** - Type definitions for Google Sign-In

**Utilities:**
- **clsx 2.1.1** - Conditional className builder
- **tailwind-merge 3.4.0** - Merge Tailwind class conflicts
- **undici 7.18.2** - HTTP client (Node.js built-in alternative)
- **use-image 1.1.4** - React hook for image loading
- **source-map 0.7.6** - Source map support for debugging
- **dotenv 16.4.5** - Environment variable loading

## Configuration

**Environment:**
- Configuration via `.env.local` (development) and Vercel environment variables (production)
- Required vars documented in CLAUDE.md:
  - Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
  - AI Models: `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` (implicit), `GOOGLE_AI_KEY` (implicit)
  - Image Generation: `FAL_API_KEY`
  - Web Services: `FIRECRAWL_API_KEY`, `EXA_API_KEY`, `TAVILY_API_KEY`
  - Meta Ads: `META_APP_ID`, `META_APP_SECRET`
  - Email: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
  - Notion (optional): `NOTION_TOKEN`, `NOTION_BLOG_DATABASE_ID`
  - App: `NEXT_PUBLIC_APP_URL`

**Build:**
- **next.config.mjs** - Next.js configuration with image optimization for Supabase, Fal.ai, and picsum.photos
- **tailwind.config.js** - Tailwind CSS 4 configuration (file not present; using PostCSS plugin)
- **.prettierrc** - Code formatting (100 char line width, double quotes, 2-space tabs, trailing commas)
- **eslint.config.mjs** - ESLint with `next/core-web-vitals` preset
- **jsconfig.json** - Path aliases: `@/*` → `./src/*`, `@/config/*` → `./config/*`, `@/playbooks/*` → `./playbooks/*`

## Platform Requirements

**Development:**
- Node.js (check `.nvmrc` for exact version)
- npm for dependency management
- Supabase account for database and authentication
- Google OAuth credentials for sign-in
- API keys for external services (Fal, Firecrawl, Exa, Tavily, Meta, Resend, OpenRouter)

**Production:**
- **Hosting:** Vercel (Next.js first-class support, ~5 min max function duration per CLAUDE.md)
- **Database:** Supabase Postgres (serverless compatible)
- **Authentication:** Supabase Auth (Google OAuth + Email)
- **CDN:** Vercel Edge Network
- **Image Delivery:** Supabase Storage + Vercel Image Optimization

---

*Stack analysis: 2025-03-03*
