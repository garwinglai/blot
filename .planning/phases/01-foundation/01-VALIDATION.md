---
phase: 1
slug: foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-03
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | None configured (per CLAUDE.md: "No test framework is configured") |
| **Config file** | none |
| **Quick run command** | `npm run lint` |
| **Full suite command** | `npm run build` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm run lint`
- **After every plan wave:** Run `npm run build`
- **Before `/gsd:verify-work`:** Full build must pass + manual verification of all 5 success criteria
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01-xx | 01 | 1 | BRND-01 | manual | Verify via UI: Brand Kit shows price inputs on product images | N/A | ⬜ pending |
| 01-01-xx | 01 | 1 | BRND-01 | lint+build | `npm run lint && npm run build` | ✅ | ⬜ pending |
| 01-02-xx | 02 | 1 | BRND-02 | manual | Import a known ecommerce site and verify prices populate | N/A | ⬜ pending |
| 01-02-xx | 02 | 1 | BRND-02 | lint+build | `npm run lint && npm run build` | ✅ | ⬜ pending |
| 01-03-xx | 03 | 1 | BRND-03 | manual | Connect Meta account, check IntegrationCard for pixel badge | N/A | ⬜ pending |
| 01-03-xx | 03 | 1 | BRND-04 | manual | Check Supabase `user_integrations.metadata` after connect | N/A | ⬜ pending |
| 01-03-xx | 03 | 1 | BRND-05 | manual | Create a test campaign via chat, verify no deprecation errors | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

*Existing infrastructure covers all phase requirements. No test framework needed — Phase 1 changes are verified via lint, build, and manual UI/API testing.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Price field on product images | BRND-01 | UI component — no test framework | Open Brand Kit, verify price input appears on product image cards |
| Margin input on business profile | BRND-01 | UI component — no test framework | Open Brand Kit, verify margin % input field exists |
| Price scraping auto-fills | BRND-02 | Requires live website + Firecrawl | Import an ecommerce site URL, verify scraped prices appear on product images |
| Pixel status badge on Meta card | BRND-03 | Requires Meta OAuth flow | Connect Meta account, verify pixel status badge appears |
| Pixel status stored in DB | BRND-04 | Database verification | After Meta connect, check `user_integrations.metadata.pixel_status` in Supabase |
| Meta API v25.0 works | BRND-05 | Requires live Meta API call | Create campaign via chat, verify no deprecation errors in server logs |
| Strategy engine uses pixel status | BRND-04 | Logic verification | Check strategy output with different pixel statuses |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
