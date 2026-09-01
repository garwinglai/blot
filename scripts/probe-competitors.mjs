/**
 * Run the real onboarding competitor search against a set of businesses.
 *
 * The whole pipeline: term choice, Ad Library searches, the pick, the
 * per-advertiser library read, and every gate. What comes back is what a visitor
 * would see on the Competitors tab.
 *
 * ⚠️ THIS SPENDS MONEY. Each business is up to 9 Ad Library searches plus 4 model
 * calls. Keep the list short.
 *
 *   npx vite-node --config vitest.config.js scripts/probe-competitors.mjs
 *   npx vite-node --config vitest.config.js scripts/probe-competitors.mjs -- lolliday
 *
 * Writes probe-competitors.json next to the repo root for the report to render.
 */
import fs from "node:fs";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const { researchCompetitors } = await import("@/services/onboarding/competitorResearch");

/**
 * ⚠️ LOLLIDAY'S ANALYSIS IS THE REAL STORED ONE, copied from the lead row that
 * produced the bad run (2026-08-31 23:46). Changing it invalidates the
 * comparison — the point of this case is that the INPUT is held fixed.
 */
const CASES = {
  lolliday: {
    label: "Lolliday — local kids party design, Atlanta",
    host: "lollidaystudio.com",
    businessName: "Lolliday",
    analysis: {
      business_name: "Lolliday",
      industry: "Professional Services",
      tagline: "DREAM IT UP.   LIVE IT UP.",
      business_description:
        "Lolliday is a full-service event design and styling studio based in Atlanta. We create bespoke party experiences, offering everything from custom balloon installations, invitations, cakes, florals, and rentals to unique backdrops and props. Clients can choose pre-fixe kids party packages or tailor their celebration with a la carte options for a truly memorable event.",
    },
  },
  pilates: {
    label: "Local service, another city — tests the city rule",
    host: "example-pilates.com",
    businessName: "Mile High Reformer",
    analysis: {
      business_name: "Mile High Reformer",
      industry: "Fitness",
      business_description:
        "A boutique reformer pilates studio in Denver offering small group classes, private sessions and beginner courses.",
    },
  },
  petfurniture: {
    label: "National DTC e-commerce — tests that specificity still works",
    host: "example-pets.com",
    businessName: "NomoHaus",
    analysis: {
      business_name: "NomoHaus",
      industry: "Pet Supplies",
      business_description:
        "Design-led pet furniture and gear: cooling mats, washable pee pads, elevated dog beds and modern cat trees.",
    },
  },
};

const wanted = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const keys = wanted.length ? wanted : Object.keys(CASES);

const results = [];
for (const k of keys) {
  const c = CASES[k];
  if (!c) { console.log(`?? unknown case "${k}"`); continue; }
  console.log(`\n${"=".repeat(72)}\n${k}: ${c.label}\n${"=".repeat(72)}`);
  const t0 = Date.now();
  const out = await researchCompetitors({
    brand: { analysis: c.analysis },
    businessName: c.businessName,
    host: c.host,
  }).catch((e) => ({ _error: e.message }));
  const secs = ((Date.now() - t0) / 1000).toFixed(1);

  const row = {
    key: k,
    label: c.label,
    business: c.businessName,
    seconds: Number(secs),
    error: out?._error || null,
    empty: !out || !out.brands?.length,
    keywords: out?.keywords || [],
    market: out?.market || null,
    reads: out?.reads || [],
    brands: (out?.brands || []).map((b) => ({
      page_name: b.page_name.trim(),
      ad_count: b.ad_count,
      link_domain: b.link_domain,
      shown_ads: b.ads.length,
      stats: b.stats || null,
      median_body: median(b.ads.map((a) => (a.ad_creative_bodies?.[0] || "").length)),
      sample: (b.ads[0]?.ad_creative_bodies?.[0] || "").slice(0, 150),
    })),
  };
  results.push(row);

  console.log(`  ${secs}s | searched: ${row.keywords.join(" / ") || "(none)"}`);
  if (row.error) console.log(`  ERROR: ${row.error}`);
  else if (row.empty) console.log("  -> no competitors reported (honest empty state)");
  else for (const b of row.brands) {
    const d = b.stats?.durability;
    const f = b.stats?.formats;
    console.log(
      `     ${String(b.ad_count).padStart(3)} ads  ${b.page_name.padEnd(28).slice(0, 28)}  ${String(b.link_domain || "-").padEnd(26)}`
      + (d ? ` proven ${d.proven}/${b.stats.live}  longest ${b.stats.longest_days}d  ${f.video}v/${f.image}i/${f.carousel}c` : ""),
    );
  }
  if (row.market) {
    const m = row.market;
    console.log(`  MARKET: ${m.live} live across ${m.brands} · proven ${m.durability.proven} / building ${m.durability.building} / testing ${m.durability.testing}`
      + ` · ${m.formats.video}v/${m.formats.image}i/${m.formats.carousel}c · dominant ${m.dominant_format || "mixed"} · longest ${m.longest_days}d`);
  }
  for (const r of row.reads) console.log(`  READ[${r.chart}] ${r.read}`);
}

function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

const path = "probe-competitors.json";
fs.writeFileSync(path, JSON.stringify({ ran_at: new Date().toISOString(), results }, null, 2));
console.log(`\nwrote ${path}`);
