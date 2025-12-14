# Blot Backlog & Future Work

Deferred tasks, ideas, and improvements tracked for future sessions.

---

## Critical - Security

- [ ] Review dev auth bypass in middleware (NODE_ENV check)
- [ ] Add input validation to API routes (title, email, fileKey)
- [ ] Remove debug console.logs from production code
- [ ] Add rate limiting to API endpoints (chat, upload, waitlist)

---

## High Priority - Production Essentials

### SEO & Infrastructure
- [ ] Create `public/robots.txt`
- [ ] Create sitemap (static or dynamic `src/app/sitemap.js`)
- [ ] Add `public/favicon.ico` (have .png only)
- [ ] Add security headers to `next.config.mjs` (X-Frame-Options, CSP, etc.)

### Error Handling
- [ ] Create root `src/app/error.jsx` (only platform has one)
- [ ] Create `src/app/loading.jsx` and `src/app/(platform)/loading.jsx`

### Loading States
- [ ] Design branded loading states (not generic spinners)
- [ ] Create reusable `<LoadingState />` component
- [ ] Blottie loading animation concept (spinning compass, thinking pose)

---

## Medium Priority - Code Quality

### Large Files to Split
- [ ] Split `figma.js` when reviving (383 lines → modules) - archived in `_archive/_blot/figma/`
- [ ] Review `useAssets.js` (230 lines) - consider splitting
- [ ] Consider splitting `ChatAnimation.jsx` (352 lines) - demo only, lower priority

### Performance
- [ ] Add React.memo to ColorTile, AssetCard, Dropdown components
- [ ] Add useMemo to renderStyledOverlay in ChatInput
- [ ] Consolidate duplicate mention parsing utilities

### Metadata
- [ ] Add metadata exports to all platform pages (/home, /brand/*, /ads/*, etc.)

---

## Future - Integrations

All integrations archived for proper implementation later:

- [ ] Revive Figma integration properly (code in `_archive/_blot/figma/`)
  - Fix postMessage origin security
  - Add origin validation in hook
  - Split service into modules
- [ ] Build Meta Ads integration
- [ ] Build Google Ads integration
- [ ] Create shared OAuth utility for all integrations

---

## Future - Features

### Chat System
- [ ] Add "Show more" modal for mention dropdowns (currently logs to console)
- [ ] Implement message editing
- [ ] Add conversation search/filter
- [ ] Token usage display in UI

### Brand Kit
- [ ] Color contrast checker for brand colors
- [ ] Font preview in typography section
- [ ] Voice tone analyzer

---

## Low Priority / Ideas

### UX Improvements
- [ ] Keyboard shortcuts guide (? key)
- [ ] Command palette (Cmd+K)
- [ ] Dark mode toggle (theme already supports it)
- [ ] Onboarding tour for new users
- [ ] PWA manifest.json
- [ ] OpenGraph meta tags for social sharing

### Performance
- [ ] Image optimization pipeline for assets
- [ ] Lazy load chat history (pagination)
- [ ] Service worker for offline support

### Analytics
- [ ] Usage metrics dashboard
- [ ] AI response quality feedback
- [ ] Popular features tracking

---

## Completed (Archive)

### Dec 2024
- [x] Chat system implementation with SSE streaming
- [x] Mention system (@assets, #brand, /integrations)
- [x] 404 page with Blottie illustration
- [x] Error boundary for platform
- [x] Extract `fetchUserData` to shared service
- [x] Split `ChatInput.jsx` into modular components
- [x] Standardize barrel exports across codebase
- [x] Extract `parseContent` and `parseSSEStream` utilities
- [x] Privacy Policy and Terms of Service pages (Termly embeds)
- [x] Cookie consent banner
- [x] Archive Figma integration (half-baked) to `_archive/_blot/figma/`
- [x] Organize _archive folder (_lumi for old code, _blot for WIP)

---

## Notes

- This file is for tracking work across sessions
- Move completed items to archive section with date
- Update priority levels as project evolves
- Figma code preserved in `_archive/_blot/figma/` for reference when building integrations properly
