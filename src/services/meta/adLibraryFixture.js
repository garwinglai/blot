/**
 * Dev-only fixture for the Meta Ad Library.
 *
 * Pulled live from the Meta Ad Library via MCP on 2026-05-29, then normalized
 * into the production response shape so the rest of the stack (tool → stream
 * lift → metadata → panel) sees the same data shape it will see post-launch.
 *
 * Used only when META_AD_LIBRARY_USE_FIXTURE === "true". Not imported in
 * production builds (the import sits behind the env-var check in adLibrary.js
 * so tree-shaking keeps it out).
 *
 * Field-population caveat — the Ad Library API returns ad_creative_bodies +
 * link descriptions only sometimes (image ads usually yes, video-only ads
 * often no). The fixture preserves that reality: most entries have only a
 * headline. The panel UI gracefully degrades on missing fields.
 */

const AD_LIBRARY_FIXTURES = {
  "meal kit": [
    {
      id: "1312646270936602",
      page_id: "771180503213065",
      page_name: "Mr. Mac's Discount Grocery Outlet",
      ad_creative_link_titles: [],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1312646270936602",
      ad_delivery_start_time: "2026-05-30T13:21:41.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1704839504043229",
      page_id: "726689637732625",
      page_name: "Healthybud",
      ad_creative_link_titles: ["Upgrade their bowl. 30% off today!"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1704839504043229",
      ad_delivery_start_time: "2026-05-30T13:04:22.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1490115065363973",
      page_id: "726689637732625",
      page_name: "Healthybud",
      ad_creative_link_titles: ["Healthy food for picky dogs. 30% off."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1490115065363973",
      ad_delivery_start_time: "2026-05-30T13:07:10.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "887274521050543",
      page_id: "933351899853432",
      page_name: "Anna Reid",
      ad_creative_link_titles: ["Read this if nobody told you about the first 72 hours"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=887274521050543",
      ad_delivery_start_time: "2026-05-30T12:52:40.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1471945267464220",
      page_id: "968007903070274",
      page_name: "Jessica Davis",
      ad_creative_link_titles: ["Metformin won't fix high blood sugar."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1471945267464220",
      ad_delivery_start_time: "2026-05-30T13:09:02.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "3379525475557849",
      page_id: "60686173217",
      page_name: "Kroger",
      ad_creative_link_titles: ["Kids Eat Free + Free Shipping"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=3379525475557849",
      ad_delivery_start_time: "2026-05-30T12:51:54.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "882191121566238",
      page_id: "1109646758889897",
      page_name: "Mucus Free Reset",
      ad_creative_link_titles: ["I spent $800 on Mucinex, NAC, and saline rinses that did nothing."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=882191121566238",
      ad_delivery_start_time: "2026-05-30T12:51:16.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1652135546064361",
      page_id: "114747108082495",
      page_name: "Cousins Maine Lobster - Virginia",
      ad_creative_link_titles: ["Cousins Maine Lobster at Lowe's Home Improvement – Lexington"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1652135546064361",
      ad_delivery_start_time: "2026-05-30T13:23:14.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
  ],

  skincare: [
    {
      id: "1695876088101334",
      page_id: "104777841954842",
      page_name: "Dr. Kelly",
      ad_creative_link_titles: ["Science Proved It Wrong"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1695876088101334",
      ad_delivery_start_time: "2026-05-19T03:09:35.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1522249896217304",
      page_id: "104777841954842",
      page_name: "Dr. Kelly",
      ad_creative_link_titles: ["Science Proved It Wrong"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1522249896217304",
      ad_delivery_start_time: "2026-05-19T02:31:59.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "995757442977013",
      page_id: "100792435339754",
      page_name: "Inblair",
      ad_creative_link_titles: ["My Skin's Little Secret"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=995757442977013",
      ad_delivery_start_time: "2026-05-18T15:48:24.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "865374569936430",
      page_id: "100792435339754",
      page_name: "Inblair",
      ad_creative_link_titles: ["My Skin's Little Secret"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=865374569936430",
      ad_delivery_start_time: "2026-05-18T16:10:42.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1304539007673980",
      page_id: "100792435339754",
      page_name: "Inblair",
      ad_creative_link_titles: ["My Skin's Little Secret"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1304539007673980",
      ad_delivery_start_time: "2026-05-19T19:02:20.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
  ],

  "dog bed": [
    {
      id: "1614343199659973",
      page_id: "909850115535330",
      page_name: "Bark Crew",
      ad_creative_link_titles: ["You spent $3,000 on your mattress. Your dog got a $40 pancake."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1614343199659973",
      ad_delivery_start_time: "2026-05-28T01:42:08.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "AUD",
    },
    {
      id: "1297374482599515",
      page_id: "909850115535330",
      page_name: "Bark Crew",
      ad_creative_link_titles: ["Night 1. Free returns if you don't see a difference."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1297374482599515",
      ad_delivery_start_time: "2026-05-28T02:53:19.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "AUD",
    },
    {
      id: "891057700693291",
      page_id: "909850115535330",
      page_name: "Bark Crew",
      ad_creative_link_titles: ["I ignored the signs for longer than I want to admit."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=891057700693291",
      ad_delivery_start_time: "2026-05-28T00:44:36.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "AUD",
    },
    {
      id: "2448394782290893",
      page_id: "909850115535330",
      page_name: "Bark Crew",
      ad_creative_link_titles: ["You spent $2,000 on your mattress. Your dog got a $40 foam pad that collapsed before winter."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=2448394782290893",
      ad_delivery_start_time: "2026-05-28T01:36:46.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "AUD",
    },
    {
      id: "2346960469147569",
      page_id: "909850115535330",
      page_name: "Bark Crew",
      ad_creative_link_titles: ["She stopped groaning when she lay down."],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=2346960469147569",
      ad_delivery_start_time: "2026-05-28T01:25:06.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "AUD",
    },
  ],

  "luxury pet bed": [
    {
      id: "974975602173117",
      page_id: "383221532306169",
      page_name: "Wasatch Pup",
      ad_creative_link_titles: ["Calm Command - Luxury Orthopedic Dog Bed"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=974975602173117",
      ad_delivery_start_time: "2026-05-30T11:54:54.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "2273819039692260",
      page_id: "383221532306169",
      page_name: "Wasatch Pup",
      ad_creative_link_titles: ["Calm Command - Luxury Orthopedic Dog Bed"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=2273819039692260",
      ad_delivery_start_time: "2026-05-30T11:57:37.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    // The apartment ads below are the actual noise the real Ad Library API
    // returns for this search — "bed" matches "1 bed 1 bath" apartment copy.
    // Kept in the fixture so the panel demos the real-world signal/noise mix.
    {
      id: "4291977394409716",
      page_id: "383530481518495",
      page_name: "The Zoe and Valen",
      ad_creative_link_titles: ["The Zoe | Luxury Apartments in National Landing"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=4291977394409716",
      ad_delivery_start_time: "2026-05-30T12:50:08.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "879432958505283",
      page_id: "132994789490",
      page_name: "RiverHouse Apartments",
      ad_creative_link_titles: ["Elevated Living at RiverHouse – Luxury Apartments in Pentagon City!"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=879432958505283",
      ad_delivery_start_time: "2026-05-30T12:57:39.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1705052004012362",
      page_id: "104500024533324",
      page_name: "8001 Woodmont",
      ad_creative_link_titles: ["8001 Woodmont | Elegant Apartments | Pet-Friendly Community"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1705052004012362",
      ad_delivery_start_time: "2026-05-30T13:19:58.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "27027129283563900",
      page_id: "877942128746220",
      page_name: "Orchard Park Apartments - Idaho Falls, ID",
      ad_creative_link_titles: ["Luxury Apartments with Resort-Style Amenities — Tour Today"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=27027129283563900",
      ad_delivery_start_time: "2026-05-30T13:09:46.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
  ],

  "productivity app": [
    {
      id: "1433975915163298",
      page_id: "142579132262410",
      page_name: "Brainway App",
      ad_creative_link_titles: ["Overcome Procrastination Naturally"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1433975915163298",
      ad_delivery_start_time: "2026-05-19T04:33:22.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1262763462330132",
      page_id: "142579132262410",
      page_name: "Brainway App",
      ad_creative_link_titles: ["Overcome Procrastination Naturally"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1262763462330132",
      ad_delivery_start_time: "2026-05-20T16:41:56.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "2196991094392941",
      page_id: "142579132262410",
      page_name: "Brainway App",
      ad_creative_link_titles: ["Overcome Procrastination Naturally"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=2196991094392941",
      ad_delivery_start_time: "2026-05-19T04:31:23.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
    {
      id: "1518392340288740",
      page_id: "105971915477187",
      page_name: "Rochelle Walsh - Joyful & Present",
      ad_creative_link_titles: ["Your Greatest Strength Is Costing You"],
      ad_creative_bodies: [],
      ad_snapshot_url: "https://www.facebook.com/ads/library/?id=1518392340288740",
      ad_delivery_start_time: "2026-03-30T22:13:03.000Z",
      publisher_platforms: ["facebook", "instagram"],
      currency: "USD",
    },
  ],
};

/**
 * Match a search term to the closest fixture niche. Returns an empty array
 * when no niche matches — same as the real API would return for an unmatched
 * keyword. Substituting a different niche silently would mislead the UI
 * tester (e.g. searching "luxury pet bed" but seeing meal kit ads).
 *
 * Available fixture niches (case-insensitive substring match):
 *   - meal kit
 *   - skincare
 *   - dog bed          (clean signal — Bark Crew copy is exceptional)
 *   - luxury pet bed   (intentionally noisy — apartments + Wasatch Pup)
 *   - productivity app
 */
export function findFixtureFor(searchTerms) {
  const key = String(searchTerms || "").toLowerCase().trim();
  if (!key) return [];

  if (AD_LIBRARY_FIXTURES[key]) return AD_LIBRARY_FIXTURES[key];

  for (const [fixtureKey, ads] of Object.entries(AD_LIBRARY_FIXTURES)) {
    if (key.includes(fixtureKey) || fixtureKey.includes(key)) return ads;
  }

  return [];
}
