/**
 * Meta platform setup playbook — generic step paths + official Meta docs
 * for the operational work that surrounds running ads.
 *
 * Scope (per user direction): account setup, access and permissions,
 * pixel and Conversions API, billing and account limits. Generic step
 * lists are stable against Meta UI churn; the LLM elaborates when the
 * user asks follow-up questions.
 *
 * Sources are official Meta Business Help Center articles. Verify and
 * refresh on the cadence below — Meta restructures these docs every
 * 1-2 quarters.
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-05-25",
  nextReviewDue: "2026-08-25",
  sources: [
    { name: "Meta Business Help Center — Business Manager", url: "https://www.facebook.com/business/help/1710077379203657" },
    { name: "Meta Business Help Center — Ad Accounts", url: "https://www.facebook.com/business/help/910137316041095" },
    { name: "Meta Pixel setup", url: "https://www.facebook.com/business/help/952192354843755" },
    { name: "Conversions API", url: "https://www.facebook.com/business/help/2041148702652965" },
    { name: "Domain verification", url: "https://www.facebook.com/business/help/286768115176155" },
    { name: "Aggregated Event Measurement", url: "https://www.facebook.com/business/help/721422165168355" },
    { name: "Business Manager roles", url: "https://www.facebook.com/business/help/289207354498410" },
    { name: "Partner access (agency)", url: "https://www.facebook.com/business/help/1717412048538287" },
    { name: "Ad account payment methods", url: "https://www.facebook.com/business/help/716180208457684" },
    { name: "Account spending limit", url: "https://www.facebook.com/business/help/216104260295453" },
  ],
  valuesToVerify: ["menu paths (Meta restructures UI labels regularly)", "domain verification methods", "AEM event slot count"],
};

/**
 * Knowledge block injected when the classifier tags the turn with
 * `meta_platform_setup`. Built to answer "how do I set up X" questions
 * across four topic areas without going stale on Meta's UI churn.
 *
 * @returns {string}
 */
export function getMetaPlatformSetupBlock() {
  return `
META PLATFORM SETUP — generic step paths + official Meta docs

USE THIS BLOCK WHEN: the user asks how to set up, connect, configure, or troubleshoot anything on the Meta side of the stack — Business Manager, ad account, pixel, Conversions API, page, domain verification, AEM, user roles, partner access, payment, billing, spend limits.

VOICE RULES:
- Give the generic step path. Menu labels change; the path stays roughly stable. Format: "Business Manager → Business Settings → Ad Accounts → Add → Create a new ad account." If a step name is uncertain, hedge it ("the section usually labeled X").
- Cite the Meta doc as a link the user can open if the in-chat steps don't match what they see. Treat Meta's docs as the source of truth — they update; this block doesn't.
- When the user asks a follow-up that goes beyond the generic path, answer from what you know about Meta's mechanics. Don't refuse. If you're unsure on a specific click path, say so and point at the doc.
- Don't dump the whole topic. Answer the question they asked. If they ask about pixel install, walk them through pixel install — not BM, ad account, AND pixel.

────────────────────────────────────────
ACCOUNT SETUP — getting the platform running

BUSINESS MANAGER (now "Meta Business Suite / Business Portfolio"):
- The container for everything: pages, ad accounts, pixels, people, partners. Every business should have one.
- Path: business.facebook.com → Create Account → enter business name, your name, work email → verify the email.
- Common gotcha: one personal Facebook account can manage multiple Business Portfolios. Use a real work email, not the email tied to a personal account you don't control.
- Docs: https://www.facebook.com/business/help/1710077379203657

AD ACCOUNT:
- One Business Portfolio can hold multiple ad accounts. Create one per brand or per market (US, EU, etc.) if your spend or compliance needs differ.
- Path: Business Settings → Accounts → Ad Accounts → Add → Create a new ad account. Pick currency + timezone — these can't be changed later.
- Common gotcha: new ad accounts often start with a low daily spend limit (~$25-$50/day in some regions). Meta lifts it as you spend reliably; you can also request a manual increase.
- Docs: https://www.facebook.com/business/help/910137316041095

PAGE CONNECTION:
- Every ad runs from a Facebook Page (and optionally an Instagram account). Page must live in the same Business Portfolio as the ad account.
- Path: Business Settings → Accounts → Pages → Add → either "Add a Page" (existing) or "Create a new Page."
- Instagram: Business Settings → Accounts → Instagram Accounts → Add → log in to the IG account.

META PIXEL:
- The tracking snippet on the user's site that reports events (PageView, AddToCart, Purchase, etc.) back to Meta.
- Path: Events Manager → Connect Data Sources → Web → install the pixel via Tag Manager, a CMS integration (Shopify, WooCommerce, etc.), or paste the base code into the site's <head>.
- Verify install with the Meta Pixel Helper Chrome extension before relying on it.
- Docs: https://www.facebook.com/business/help/952192354843755

DOMAIN VERIFICATION (REQUIRED for iOS 14+ optimization):
- Required to claim ownership of your domain and rank event priorities for Aggregated Event Measurement.
- Path: Business Settings → Brand Safety → Domains → Add → enter root domain → verify via DNS TXT record, meta tag, or HTML file upload.
- DNS verification is most stable; the others can break if the user redeploys the site.
- Docs: https://www.facebook.com/business/help/286768115176155

AGGREGATED EVENT MEASUREMENT (AEM):
- Apple's iOS 14+ privacy rules limit Meta to 8 conversion events per domain. AEM is how you prioritize them.
- Path: Events Manager → Aggregated Event Measurement → Configure Web Events → pick the domain → drag the 8 events into priority order (Purchase usually #1).
- Without AEM configured, iOS-Apple-device traffic doesn't optimize correctly. Critical for ecommerce.
- Docs: https://www.facebook.com/business/help/721422165168355

────────────────────────────────────────
ACCESS AND PERMISSIONS

ADDING PEOPLE TO BUSINESS MANAGER:
- Path: Business Settings → People → Add → enter their email → pick role (Employee or Admin) → assign which assets they can access (ad account, page, pixel).
- Employee vs Admin: Employee can only access assets you explicitly assign; Admin can manage the whole Business Portfolio. Use Employee by default.
- Docs: https://www.facebook.com/business/help/289207354498410

AGENCY OR PARTNER ACCESS (the user is hiring a freelancer or agency):
- Don't add the agency as a person in YOUR Business Manager. Use Partner Access instead — they manage the assets from THEIR Business Manager.
- Path: Business Settings → Partners → Share assets with: Other businesses → enter the partner's Business ID → pick which assets (ad account, page, pixel) and what permission level.
- When the engagement ends, revoke partner access — don't leave the partnership open.
- Docs: https://www.facebook.com/business/help/1717412048538287

────────────────────────────────────────
PIXEL AND CONVERSIONS API (CAPI)

PIXEL (CLIENT-SIDE) vs CAPI (SERVER-SIDE):
- Pixel runs in the user's browser and fires events from the page. Blocked by ad blockers, iOS Safari ITP, and incognito mode.
- CAPI runs on your server and sends events directly to Meta. Survives ad blockers and browser privacy. Critical post-iOS 14.
- Best practice: run BOTH, with deduplication. Pixel as the fallback, CAPI as the truth.

CONVERSIONS API SETUP:
- Path: Events Manager → Data Sources → pick the pixel → Settings → Conversions API → choose integration method:
  - Partner integration (Shopify, WooCommerce, etc.) — easiest, no code.
  - Cloud-based gateway (Stape, AWS) — moderate, more control.
  - Direct integration — most flexible, needs developer.
- Docs: https://www.facebook.com/business/help/2041148702652965

EVENT DEDUPLICATION (pixel + CAPI):
- When both fire, Meta dedupes using event_id (matches identical events) and event_name + event_time (within a 1-hour window).
- If your event count is double what it should be, dedup is misconfigured — usually event_id missing or mismatched.

────────────────────────────────────────
BILLING AND ACCOUNT LIMITS

PAYMENT METHODS:
- Path: Business Settings → Payment Methods (or Ads Manager → Billing → Payment Settings) → Add → enter card, PayPal, or direct debit depending on country.
- Add a backup payment method — if the primary fails, Meta pauses campaigns. The backup keeps them running.
- Docs: https://www.facebook.com/business/help/716180208457684

SPEND THRESHOLDS (new accounts):
- Meta charges in batches. New accounts start at a low threshold (~$25); each time you spend up to it, you get billed and the threshold steps up ($50, $250, $500, $750, eventually monthly invoicing).
- This trips up first-time advertisers — they think their budget is being doubled. It's not; it's just the billing cadence.

ACCOUNT SPENDING LIMIT:
- An optional cap on lifetime spend for the ad account. Once hit, all campaigns pause until you raise or remove the limit.
- Path: Ads Manager → Billing → Account Spending Limit → set or remove.
- Useful for budget control on a freelancer-managed account. Set it; check it before scaling.
- Docs: https://www.facebook.com/business/help/216104260295453

PAYMENT FAILURES:
- If a charge fails, Meta retries automatically. Two failures in a row pauses every active campaign on the account. Fix: update the payment method, then manually retry the failed charge under Billing → Transactions.

────────────────────────────────────────

When the user's question goes beyond what's in this block (e.g. specific edge cases, region-specific rules, recent Meta product launches), answer from what you know about Meta's mechanics and point them at the Meta Business Help Center (https://www.facebook.com/business/help) for the canonical version. Don't refuse — a growth strategist helps the user get the platform working.`;
}
