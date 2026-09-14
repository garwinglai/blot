/**
 * Seed keywords for the advertiser sweep. A plain ordered list — no model
 * chooses these, the sweep walks the array from index 0.
 *
 * ⚠️ The number beside each keyword is the measured share of advertisers it
 * returns that fall in Blot's avatar band (500-150k page likes, i.e. plausibly
 * $50-200k/mo owner-operators rather than Amazon).
 *
 * ⚠️ The order is the quality control. The sweep stops as soon as it hits the
 * target count, so the best-measured keywords run first. Adding a keyword in
 * the middle silently downgrades everything after it — append, or re-measure.
 *
 * ⚠️ Narrow product terms beat broad category terms: a broad term like "protein
 * powder" or "vitamins" is owned by giant advertisers who run so many ads they
 * fill the results. Add specific products, not categories.
 *
 * Weighted toward product (37) over service (12) by request.
 */

export const SWEEP_KEYWORDS = [
  // ---- Product, narrow, measured >=70% ----------------------------------
  "scalp serum",          // 95%
  "creatine gummies",     // 92%
  "self tanner",          // 90%
  "magnesium glycinate",  // 89%
  "cat scratcher",        // 89%
  "foam roller",          // 88%
  "posture corrector",    // 86%
  "tallow balm",          // 86%
  "castor oil",           // 84%
  "mushroom coffee",      // 83%
  "compression socks",    // 83%
  "gua sha",              // 82%
  "dog bed",              // 82%
  "dog training treats",  // 82%
  "sea moss gel",         // 80%
  "standing desk",        // 79%
  "shilajit",             // 78%
  "dog supplements",      // 77%
  "activewear",           // 76% (from the first live sweep)
  "reusable water bottle",// 75%
  "linen sheets",         // 75%
  "resistance bands",     // 75%
  "pickleball paddle",    // 75%
  "hair growth",          // 75%
  "bird feeder",          // 74%
  "swimwear",             // 74%
  "shapewear",            // 74%
  "silk pillowcase",      // 73%
  "cold plunge",          // 73%
  "water filter pitcher", // 73%
  "orthopedic insoles",   // 73%
  "sunglasses",           // 72%
  "weighted blanket",     // 71%
  "permanent jewelry",    // 71%
  "yoga mat",             // 70%
  "leather wallet",       // 70%
  "cat litter",           // 70%

  // ---- Service, the survivors of the first live sweep --------------------
  "botox",                  // 90%
  "personal injury lawyer", // 85%
  "pest control",           // 85%
  "lasik",                  // 83%
  "med spa",                // 78%
  "hvac repair",            // 73%
  "dental implants",        // 69%
  "invisalign",             // 67%
  "roofing",                // 67%

  // ---- Volume backup, 60-68%. Only reached if the target is not met above.
  "greens powder",        // 68%
  "coffee subscription",  // 68%
  "collagen peptides",    // 67%
  "retinol serum",        // 67%
  "dog treats",           // 65%
  "watches",              // 65%
  "kitchen remodel",      // 64%
  "mattress",             // 64%
  "solar panels",         // 63%
  "pet supplies",         // 63%
  "cat tree",             // 61%
  "jewelry",              // 61%
  "beard oil",            // 60%
  "colostrum supplement", // 60%
];
