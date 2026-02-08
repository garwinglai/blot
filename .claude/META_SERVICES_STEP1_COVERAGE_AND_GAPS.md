# Meta Services Step 1: Coverage & Optional Gaps

**Purpose:** Notes on what Step 1 (Meta write operations) covers for “managing and executing campaigns via chat directly to Meta,” and what’s missing only if we expand scope. For later when we add some of these ideas.

---

## What Step 1 Already Covers (Full Service for the Plan)

For the plan’s scope (create, duplicate, update, push live, plus ad set/ad and bulk), Step 1 is sufficient.

| Area | What Blot Can Do Via Chat |
|------|---------------------------|
| **Campaign** | Create, duplicate (copy), update (name, status, budget), pause/activate (“push live”), archive, bulk update. |
| **Ad set** | Create, duplicate, update (name, status, budget, targeting, schedule), archive, bulk by campaign. |
| **Ad** | Create (with existing or inline creative), duplicate, update (name, status), archive, bulk by ad set or campaign. |
| **Creative** | Create (object_story_spec + optional link/image hash). Get creative details and previews for context. |
| **Read/context** | Full read side: campaigns, ad sets, ads, insights, breakdowns, account spend status, delivery estimate, recommendations/issues. `fetchCampaignContext` gives Blot enough to propose and describe actions. |

So for “manage and execute campaigns via chat directly to Meta” (propose → approve → execute), **Step 1 covers the needed operations**.

---

## Gaps (Only If We Go Beyond the Plan)

These are **not** required for the current plan; they only matter if we want Blot to support more advanced flows.

### 1. List ad accounts

- **Current:** `getAdAccounts()` exists only on the Meta oauth client (`integrations/meta/oauth.js`), not in `services/meta`.
- **Impact:** For “create campaign” we already have `ad_account_id` from the user’s integration. If we want “list my ad accounts” in chat or a picker (e.g. multi-account), we’d add a thin wrapper in `services/meta` that calls the client’s `getAdAccounts`.
- **Verdict:** Optional; not needed for full service as defined in the plan.

### 2. Ad image upload

- **Current:** No upload of images to Meta (e.g. Ad Image API) to get an `image_hash`.
- **Impact:** “Create a brand‑new ad with this image” from chat would need: upload image → get hash → createCreative → createAd. Today we can: create campaign/ad set/ad with **existing** creative, or **copy** ad (same creative).
- **Verdict:** Gap only if we want “create new ad from uploaded image” in chat; not required for duplicate/update/push/create with existing creatives.

### 3. Copy ad with creative overrides

- **Current:** `copyAd` supports `adsetId`, `statusOption`, rename; it does **not** pass Meta’s `creative_parameters`.
- **Impact:** “Duplicate this ad but change headline/image” in a single copy call would need `creative_parameters`. Today Blot can propose “duplicate ad” (same creative) or “create new ad” with a new creative if the user provides copy/specs.
- **Verdict:** Nice-to-have for “duplicate and edit in one step”; not required for full manage/execute in the plan.

### 4. DSA (EU) payor/beneficiary

- **Current:** Create/copy campaign/ad set/ad don’t accept `dsa_payor` / `dsa_beneficiary`.
- **Impact:** In EU DSA-regulated cases, Meta may require these.
- **Verdict:** Optional; add when we need EU compliance for create/duplicate from chat.

### 5. Async copy status

- **Current:** No polling for async job status when `copyCampaign(..., { deepCopy: true })` returns an async job.
- **Impact:** For very large duplicates, Meta can return an async job; we don’t surface “copy in progress” or “copy finished.”
- **Verdict:** Edge case; can add later if users often duplicate large campaigns.

---

## Summary

- **For the plan’s “managing and executing campaigns via chat directly to Meta”:** Step 1 gives full service: all create/copy/update/archive/bulk and read/context needed for Blot to propose and for the execute API to run those actions after approval.
- **Missing only if we expand scope:** List ad accounts (multi-account UX), ad image upload (new ad from image in chat), copy ad with `creative_parameters`, DSA fields, async copy status. None of these are required for the current plan.

---

*Saved for later when we go over adding some of these ideas.*
