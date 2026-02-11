# Blot — Product Context

## What Blot Is

Blot is an AI-powered marketing platform. It replaces the fragmented workflow of marketers — switching between ad managers, design tools, copywriting docs, analytics dashboards, and strategy decks — with a single conversational interface backed by AI that knows your brand.

## Who It's For

Small-to-mid-size brand owners, marketers, and growth teams who run paid ads (starting with Meta/Instagram/Facebook) and need to move fast without an agency. They care about creative quality, performance, and speed.

## The Vision

A professional, reliable, and consistent marketing AI that delivers high-quality output:

1. **Knows your brand deeply** — colors, typography, voice, assets, visual identity, competitors. Not surface-level — it understands positioning, audience, and tone.
2. **Creates at a high level** — ad copy, headlines, captions, email subjects, image creatives, campaign structures. Output should feel like it came from a senior creative director, not a template.
3. **Takes real actions** — creates campaigns, duplicates ad sets, pushes drafts live, adjusts budgets. With user approval, not autonomously.
4. **Learns from performance** — reads campaign insights, identifies what's working, recommends next moves. Closes the loop between creation and optimization.
5. **Feels like a partner, not a tool** — conversational, opinionated, concise. Blot has a voice: terse, professional warmth, no fluff.

## Core Product Areas

### 1. Home Chat (Primary Interface)
- Chat-first workspace. Users talk to Blot like a creative partner.
- Conversations persist. Users can revisit previous chats.
- Suggestive prompts (Create, Learn, Campaigns, Images, Blot's choice) guide new users and speed up power users.
- Brand Kit context is injected into every conversation so responses are always on-brand.

### 2. Brand Kit
- **Colors** — brand palette, extracted or manually set.
- **Typography** — font pairings, weights, styles.
- **Voice** — brand tone, writing style, do's and don'ts.
- **Assets** — logos, product images, lifestyle photos, uploaded or imported.
- **Competitors** — tracked competitor brands for positioning context.
- Brand Kit is the foundation. Every AI response, image, and campaign inherits from it.

### 3. Campaign Management (Meta Integration)
- Full Meta Ads integration: campaigns, ad sets, ads.
- Actions via chat: create, duplicate, update, push live — all with approval cards.
- Performance insights: ROAS, spend, impressions, CTR pulled from Meta API.
- Campaign context is available to the AI for informed recommendations.

### 4. Image Generation
- Three styles: **photo** (photorealistic), **design** (graphic/Canva-style), **concept** (quick iteration).
- Multiple aspect ratios: 1:1 (Feed), 4:5 (optimized Feed), 9:16 (Stories/Reels), 16:9 (landscape).
- Brand-aware: uses brand colors, aesthetic, and audience context in generation prompts.
- Powered by Fal (Flux models) with fallback chains.

### 5. Ad Generator & Gallery
- Structured ad creation pipeline: creative direction, layout, typography, compositing.
- Gallery of generated ads for review and iteration.
- Analysis and recommendations based on best practices.

### 6. Outreach & Leads
- Lead search and enrichment via Exa.
- Lead management table with filtering and tooling.

## Architecture Principles

- **Next.js 15 App Router** — server components where possible, client components for interactivity.
- **Supabase** — PostgreSQL database, auth, storage.
- **SWR** — client-side data fetching with caching and deduplication.
- **Vercel AI SDK** — streaming chat, tool calls, model routing.
- **Model router with fallback chains** — fast/vision/premium/chat tiers. Auto-retries on rate limits or failures.
- **SSE streaming** — chat responses stream token-by-token for responsiveness.
- **Approval cards** — destructive or high-impact AI actions require explicit user approval before execution.
- **Barrel exports** — every component folder has an `index.js` for clean imports.

## Blot's Personality

- Senior creative director meets sharp strategist.
- Terse. No fluff. Every word earns its place.
- Professional warmth, never corporate stiffness.
- No emojis. No preamble. Gets to the point.
- Leads with work or insight, not explanations of what it's about to do.
- Stays in scope: marketing, advertising, branding, content strategy, visual content.
- Opinionated when it matters. Specific over generic.

## Key Design Language

- **Paper texture** background, subtle grain overlay.
- **GT Walsheim** typeface.
- Color tokens: `ink`, `slate`, `plum`, `silver`, `paper`.
- Glow effects on active states (nav breadcrumbs, selections).
- Minimal borders, soft shadows, compact UI density.

## What Professional, Reliable, Quality, and Consistent Means for Blot

- **Zero context switching** — everything happens in one place.
- **Brand memory** — never re-explain your brand. Blot knows.
- **Action, not just advice** — Blot does things, not just suggests things.
- **Creative taste** — output quality that competes with agency work.
- **Speed** — from idea to live campaign in a single conversation.
- **Learning loop** — performance data feeds back into better recommendations.
