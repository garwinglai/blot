/**
 * v5 Phase F — diagnostic services barrel + factory.
 *
 * Master §17: services injected as dependencies into the analyzer (so
 * analyzer stays pure / testable). buildDiagnosticServices() constructs
 * the bag of bound functions the cron-side runForPlan.js threads into
 * runV5Analyzer({ diagnosticServices }).
 *
 * D5 (vision LLM) is intentionally lazy — not bound here. Orchestrators
 * fire the vision call only on user drill-in to control cost (master §17:
 * "Vision LLM lazy-loaded on user drill-in").
 */

import * as pixelHealthDerived from "./pixelHealthDerived";
import * as urlAvailability from "./urlAvailability";
import * as pageSpeed from "./pageSpeed";
import * as mobileDesktopSplit from "./mobileDesktopSplit";
import * as pdpAvailability from "./pdpAvailability";
import * as checkoutAvailability from "./checkoutAvailability";
import * as inventoryCheck from "./inventoryCheck";

export {
  pixelHealthDerived,
  urlAvailability,
  pageSpeed,
  mobileDesktopSplit,
  pdpAvailability,
  checkoutAvailability,
  inventoryCheck,
};

/**
 * Build the bag of pre-bound diagnostic functions.
 *
 * The shape matches what branches expect via `services.<name>`. Each
 * value here is a callable; the analyzer's branch evaluators decide
 * which to invoke based on their own trigger.
 */
export function buildDiagnosticServices({ adminClient, userId, campaignId } = {}) {
  return {
    pixelHealthDerived: ({ landingPageViews, outboundClicks }) =>
      pixelHealthDerived.evaluate({ landingPageViews, outboundClicks }),
    urlAvailability: (url) => urlAvailability.check(url),
    pageSpeed: (url) => pageSpeed.check(url),
    mobileDesktopSplit: (sinceDate) =>
      mobileDesktopSplit.check({ adminClient, userId, campaignId, sinceDate }),
    pdpAvailability: (url) => pdpAvailability.check(url),
    checkoutAvailability: (url) => checkoutAvailability.check(url),
    inventoryCheck: (productHandle) =>
      inventoryCheck.check({ adminClient, userId, productHandle }),
  };
}
