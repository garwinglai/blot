/**
 * Seed keywords for the advertiser sweep. A plain ordered list — no model
 * chooses these, the sweep walks the array from index 0.
 *
 * ⚠️ EVERY KEYWORD HERE WAS MEASURED, and the number beside it is the share of
 * advertisers it returned that fall in Blot's avatar band (500-150k page likes,
 * i.e. plausibly $50-200k/mo owner-operators rather than Amazon). Measured
 * 2026-09-02 against the live Ad Library, one page per keyword.
 *
 * ⚠️ THE ORDER IS THE QUALITY CONTROL. The sweep stops as soon as it hits the
 * target count, so the best-measured keywords run first and the marginal ones at
 * the bottom only get used if volume demands it. Adding a keyword in the middle
 * silently downgrades everything after it — append, or re-measure.
 *
 * ⚠️ NARROW BEATS BROAD, AND IT IS NOT CLOSE. The first sweep used category
 * words and they were the worst performers in the whole list, because giant
 * advertisers run so many ads that they own every broad term:
 *
 *     weight loss 20%   protein powder 39%   vitamins 42%   skincare serum 52%
 *     scalp serum 95%   creatine gummies 92%  self tanner 90%  gua sha 82%
 *
 * Same category, same market — the difference is entirely specificity. "toddler
 * shoes" returned SHEIN at 2.2M likes and scored 20%. Those broad terms are
 * deliberately deleted rather than reordered; they cost a call and return
 * Walmart. If you add keywords, add SPECIFIC PRODUCTS, not categories.
 *
 * Weighted toward product (37) over service (12) by request. The service terms
 * that survived are the strongest performers from the first live sweep.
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

/**
 * DELETED, WITH CAUSE — do not re-add without re-measuring:
 *   weight loss 20% · toddler shoes 20% (SHEIN) · protein powder 39% ·
 *   vitamins 42% · slow feeder bowl 45% · meal prep containers 45% ·
 *   hot sauce 46% · acne patches 47% · blue light glasses 50% ·
 *   skincare serum 52% · matcha powder 52% · body scrub 53% · packing cubes 55% ·
 *   travel backpack 56% · garden planter 56% · espresso machine 57% ·
 *   loose leaf tea 57% · massage gun (returned zero advertisers)
 */
