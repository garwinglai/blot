import { describe, it, expect, vi, beforeEach } from "vitest";

const measure = vi.fn();
let rows = new Map();

// ⚠️ THE REAL TIMEOUT, NOT A STAND-IN. pageSpeedCache derives FULL_WAIT_MS from this at module
// load, so a mock that omits it takes the whole file down at collection — and a mock that invents a
// different number would let the wait drift away from the point the requests actually abort, which
// is the only thing that makes "wait for it to finish" bounded.
vi.mock("@/services/analysis/onDemand/pageSpeed", async (importOriginal) => ({
  ...(await importOriginal()),
  measureUrl: (...a) => measure(...a),
}));
const PAID = "?utm_source=blot_speedcheck";
vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows.get(URL_) || null }) }) }),
      }),
      upsert: async (row) => { rows.set(row.url, row); return { error: null }; },
    }),
  }),
}));

const { readSpeed, primeSpeed, clearInFlight, SPEED_TTL_MS } = await import("../pageSpeedCache");

const URL_ = "https://blot.dev";
const one = (lcp) => ({ url: URL_, strategy: "mobile", source: "one simulated mobile run", field: null, lab: { largest_contentful_paint_ms: lcp } });
/**
 * A stored reading: the direct path, the paid (tag-appended) path, and the desktop comparison.
 *
 * ⚠️ THE `desktop` KEY IS PRESENT ON PURPOSE, EVEN WHEN NULL. readSpeed treats a row with no
 * desktop key at all as INCOMPLETE and re-measures it, because that is the shape written before the
 * desktop pass existed. A fixture missing the key would therefore describe an old row, and every
 * "serves the stored reading" test below would quietly be testing a refresh instead.
 */
const reading = (paidLcp, directLcp = paidLcp) => ({
  url: URL_, direct: one(directLcp), paid: one(paidLcp), desktop: null,
});
const lcp = (r) => r?.paid?.lab?.largest_contentful_paint_ms ?? null;
/**
 * How many PSI requests one measurement costs: the direct path, one desktop pass, and three paid
 * verdict samples. Named because five tests assert it, and a batch that quietly grew or shrank
 * would otherwise be five separate edits to five bare numbers.
 */
const RUNS_PER_MEASUREMENT = 5;
const store = (lcp, agoMs = 0, prev = null) => rows.set(URL_, {
  url: URL_, metrics: reading(lcp),
  previous_metrics: prev ? reading(prev) : null, previous_measured_at: prev ? "2026-08-01T00:00:00Z" : null,
  measured_at: new Date(Date.now() - agoMs).toISOString(),
});

beforeEach(() => {
  rows = new Map();
  clearInFlight();
  measure.mockReset();
  measure.mockImplementation(async (u) => one(u.includes(PAID) ? 2100 : 2100));
});

describe("a stored reading answers instantly", () => {
  it("serves a fresh row without measuring", async () => {
    store(7200);
    const out = await readSpeed(URL_);
    expect(measure).not.toHaveBeenCalled();
    expect(lcp(out)).toBe(7200);
    expect(out.stale).toBe(false);
  });

  /** ⚠️ A stale reading beats a spinner. A page's load profile does not move hourly. */
  it("serves a stale row immediately and refreshes behind it", async () => {
    store(7200, SPEED_TTL_MS + 1000);
    const out = await readSpeed(URL_);
    expect(lcp(out)).toBe(7200);
    expect(out.stale).toBe(true);
    expect(out.refreshing).toBe(true);
    expect(measure).toHaveBeenCalledTimes(RUNS_PER_MEASUREMENT);
  });

  it("says how old it is, so nothing can present it as live", async () => {
    store(7200, 3 * 3600 * 1000);
    expect((await readSpeed(URL_)).age_hours).toBeCloseTo(3, 0);
  });
});

/**
 * ⚠️ THE CASE THE WHOLE MODULE TURNS ON. Someone reads "your page takes 7.2s",
 * fixes it, and clicks Reanalyze. Handing them the stored 7.2s would tell them
 * their work did nothing — the one outcome worse than never showing the number.
 */
describe("re-checking after a fix", () => {
  it("ignores a perfectly fresh row and measures for real", async () => {
    store(7200);
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 });
    expect(measure).toHaveBeenCalledTimes(RUNS_PER_MEASUREMENT); // direct + desktop + three verdict samples
    expect(lcp(out)).toBe(2100);
  });

  it("keeps the pre-fix reading so the report can show the change", async () => {
    store(7200);
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 });
    expect(lcp(out.previous)).toBe(7200);
  });

  /** A re-check that runs long must label what it hands back, never imply it is new. */
  it("falls back to the stored reading, marked refreshing, when the measurement runs long", async () => {
    store(7200);
    measure.mockImplementation(() => new Promise((r) => setTimeout(() => r(one(2100)), 200)));
    const out = await readSpeed(URL_, { forceFresh: true, wait: 10 });
    expect(lcp(out)).toBe(7200);
    expect(out.refreshing).toBe(true);
  });
});

/**
 * ⚠️ WITHOUT THIS, `previous` DECAYS INTO NOISE. Re-measuring the same unchanged
 * page all day would overwrite the "before" with an hour-old copy of itself, and
 * the delta a fix should produce would read as zero.
 */
describe("what counts as the page having changed", () => {
  it("keeps the older reading when the new one is basically identical", async () => {
    store(7200, 0, 2000);
    measure.mockImplementation(async () => one(7300)); // ~1%, jitter
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 });
    expect(lcp(out.previous)).toBe(2000);
  });

  it("shifts it when the page genuinely moved", async () => {
    store(7200, 0, 2000);
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 }); // 2100ms, a real fix
    expect(lcp(out.previous)).toBe(7200);
  });
});

describe("nothing stored yet", () => {
  it("returns null rather than blocking when the caller cannot wait", async () => {
    expect(await readSpeed(URL_)).toBe(null);
  });

  it("measures and answers when the caller can wait", async () => {
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(lcp(out)).toBe(2100);
  });

  it("makes one request when several callers arrive together", async () => {
    measure.mockImplementation(() => new Promise((r) => setTimeout(() => r(one(2100)), 30)));
    await Promise.all([readSpeed(URL_, { wait: 5000 }), readSpeed(URL_, { wait: 5000 }), readSpeed(URL_, { wait: 5000 })]);
    expect(measure).toHaveBeenCalledTimes(RUNS_PER_MEASUREMENT); // one measurement batch, not three
  });
});

/**
 * ⚠️ `products.product_url` IS STORED BARE — "blot.dev", "www.blot.dev" — while
 * the analyzer resolves a full https URL off the Meta creative. Unnormalised, the
 * planning prime hands PSI a string that fails its web-URL check and no-ops, so
 * the row is never written and every surface still pays for a cold pass.
 */
describe("the key is canonical", () => {
  it("measures a bare domain under its https spelling", async () => {
    await readSpeed("blot.dev", { wait: 5000 });
    expect(measure).toHaveBeenCalledWith(URL_);
    expect(measure.mock.calls.some(([u]) => u.startsWith(URL_ + PAID))).toBe(true);
    expect(rows.has(URL_)).toBe(true);
  });

  it("shares one row between the two spellings", async () => {
    store(7200);
    const out = await readSpeed("blot.dev");
    expect(lcp(out)).toBe(7200);
    expect(measure).not.toHaveBeenCalled();
  });

  it("ignores something that is not a web address", async () => {
    expect(await readSpeed("not a url", { wait: 5000 })).toBe(null);
    primeSpeed("mailto:hi@blot.dev");
    expect(measure).not.toHaveBeenCalled();
  });
});

describe("priming", () => {
  it("measures a URL nobody has measured", async () => {
    primeSpeed(URL_);
    await vi.waitFor(() => expect(measure).toHaveBeenCalledTimes(RUNS_PER_MEASUREMENT));
  });

  it("does nothing when a recent reading already exists", async () => {
    store(2100);
    primeSpeed(URL_);
    await new Promise((r) => setTimeout(r, 20));
    expect(measure).not.toHaveBeenCalled();
  });

  /** A re-check must start measuring at once, not skip because the row looks fresh. */
  it("measures anyway when forced", async () => {
    store(2100);
    primeSpeed(URL_, { force: true });
    await vi.waitFor(() => expect(measure).toHaveBeenCalledTimes(RUNS_PER_MEASUREMENT));
  });
});

/**
 * ⚠️ THE OWNER TYPES THEIR ADDRESS AND SEES A FAST SITE; EVERY PAID CLICK GETS A
 * DIFFERENT PAGE. A CDN keyed on the full URL never finds its cached copy once
 * Meta appends tracking tags, so it rebuilds for every ad click. Measured on
 * blot.dev: 4381ms bare, 7320ms on the real ad link, 7314ms on the synthetic tag
 * this uses — 0.08% apart, which is what makes one probe a fair stand-in for
 * every campaign's tags.
 */
describe("the direct path and the paid path", () => {
  it("measures both, and the verdict rests on the paid one", async () => {
    measure.mockImplementation(async (u) => one(u.includes(PAID) ? 7314 : 4381));
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(out.direct.lab.largest_contentful_paint_ms).toBe(4381);
    expect(out.paid.lab.largest_contentful_paint_ms).toBe(7314);
    expect(lcp(out)).toBe(7314);
  });

  /** A half-failure must still say something true rather than nothing. */
  it("falls back to the direct reading when only the paid pass fails", async () => {
    measure.mockImplementation(async (u) => (u.includes(PAID) ? null : one(4381)));
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(out.paid).toBe(null);
    expect(out.direct.lab.largest_contentful_paint_ms).toBe(4381);
  });

  it("stores nothing when both passes fail, so a flaky minute is not cached as an answer", async () => {
    measure.mockImplementation(async () => null);
    expect(await readSpeed(URL_, { wait: 5000 })).toBe(null);
    expect(rows.size).toBe(0);
  });
});

/**
 * ⚠️ ONE NUMBER SAYS "SLOW"; THE PAIR SAYS WHY. A phone reading alone leaves the report with
 * nothing to name but the page, so it reaches for whatever it can see in a screenshot — which is
 * how it once prescribed an image format it had never been told. Fast on desktop is a WEIGHT
 * problem (the page is too much for a phone); slow on both is a SERVER problem. Different people,
 * different fixes.
 */
describe("the desktop comparison", () => {
  it("measures desktop too, and keeps it beside the mobile verdict", async () => {
    measure.mockImplementation(async (u, strategy) =>
      strategy === "desktop" ? one(1800) : one(u.includes(PAID) ? 4400 : 4300));
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(measure).toHaveBeenCalledWith(expect.stringContaining(PAID), "desktop");
    expect(out.desktop.lab.largest_contentful_paint_ms).toBe(1800);
    // The verdict is still the phone's. Desktop informs the diagnosis, never the number.
    expect(lcp(out)).toBe(4400);
  });

  /** ⚠️ A failed desktop pass must cost the owner a diagnosis, never their whole reading. */
  it("still answers when only the desktop pass fails", async () => {
    measure.mockImplementation(async (u, strategy) => (strategy === "desktop" ? null : one(4400)));
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(out.desktop).toBe(null);
    expect(lcp(out)).toBe(4400);
  });
});

/**
 * ⚠️ THE CAMPAIGN NAME RIDES IN utm_campaign. Keying on the real ad URL would give
 * every campaign its own row for one page, re-measuring the same thing over and
 * over, and a rename would silently invalidate the lot.
 */
describe("tracking tags never fragment the row", () => {
  it("collapses a real ad link onto the same key as the bare address", async () => {
    store(7314);
    const adUrl = "https://blot.dev/?utm_source=meta&utm_medium=paid&utm_campaign=Blot+Leads+2026-08&fbclid=IwAR2xyz";
    const out = await readSpeed(adUrl);
    expect(lcp(out)).toBe(7314);
    expect(measure).not.toHaveBeenCalled();
  });

  /** ⚠️ A param that changes what the page SHOWS is not tracking — it must survive. */
  it("keeps a functional param, so two real pages stay two rows", async () => {
    await readSpeed("https://blot.dev/?variant=red", { wait: 5000 });
    expect(measure).toHaveBeenCalledWith("https://blot.dev/?variant=red");
  });

  /** ⚠️ A FIXED PROBE WOULD GET CACHED AND REPORT A BROKEN SITE AS FINE. */
  it("uses a different probe each time, the way a real fbclid differs each click", async () => {
    await readSpeed(URL_, { wait: 5000 });
    clearInFlight();
    rows = new Map();
    await new Promise((r) => setTimeout(r, 2));
    await readSpeed(URL_, { wait: 5000 });
    // Four per round: three verdict samples plus the desktop comparison, which rides the paid URL
    // so it misses the CDN cache the same way the number it is compared against does.
    const probes = measure.mock.calls.map(([u]) => u).filter((u) => u.includes(PAID));
    expect(probes).toHaveLength(8);
    expect(new Set(probes).size).toBeGreaterThan(1);
  });

  it("does not let a root trailing slash become a second row", async () => {
    store(7314);
    expect(lcp(await readSpeed("https://blot.dev/"))).toBe(7314);
    expect(measure).not.toHaveBeenCalled();
  });
});

/**
 * ⚠️ ONE LIGHTHOUSE RUN IS NOT A TRUSTWORTHY NUMBER. blot.dev returned 4248, 4254,
 * 4287 and 4381ms across four consecutive runs — which reads as 3% variance and an
 * argument against repeating — then 7185, 7232 and 7334ms on the same untouched
 * URL. A single sample lands in one state or the other, so a report could call a
 * page poor one day and fine the next without anything having changed.
 */
describe("the verdict is a median, not a single run", () => {
  /**
   * ⚠️ THE DESKTOP PASS RIDES THE PAID URL TOO, so a mock that hands out samples by counting paid
   * calls silently feeds it the first one and shifts every verdict sample by one. Route on the
   * strategy, not the URL — the desktop reading is a comparison and must never be a sample.
   */
  const paidSamples = (...lcps) => {
    let n = 0;
    measure.mockImplementation(async (u, strategy) =>
      strategy === "desktop" ? one(1500) : one(u.includes(PAID) ? lcps[n++] : 4250));
  };

  it("throws out a lone wild run", async () => {
    paidSamples(7200, 7100, 4200); // the 4200 is the outlier
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(lcp(out)).toBe(7100);
  });

  it("reports how far the runs disagreed, rather than hiding it", async () => {
    paidSamples(7200, 7100, 4200);
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(out.paid.lcp_spread_ms).toBe(3000);
    expect(out.paid.samples).toBe(3);
  });

  /** ⚠️ The kept sample must be a REAL run — a blend of three describes no page load. */
  it("keeps one real run's metrics, not an average of three", async () => {
    paidSamples(7200, 7100, 4200);
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(out.paid.lab.largest_contentful_paint_ms).toBe(7100);
  });

  it("still answers when only one sample comes back", async () => {
    let n = 0;
    measure.mockImplementation(async (u, strategy) =>
      strategy === "desktop" ? one(1500) : u.includes(PAID) ? (n++ === 0 ? one(7100) : null) : one(4250));
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(lcp(out)).toBe(7100);
    expect(out.paid.lcp_spread_ms).toBe(null);
  });
});

/**
 * ⚠️ FRESH AND INCOMPLETE ARE DIFFERENT THINGS, and conflating them hid a shipped feature for a
 * day at a time. Rows written before the desktop pass existed carry no desktop reading, and being
 * inside the 24-hour TTL they answered every read — so the mobile-versus-hosting diagnosis never
 * rendered and looked like code that had not landed.
 */
describe("a row can be fresh and still not have everything", () => {
  const storeWithout = (lcp) => rows.set(URL_, {
    url: URL_,
    // Deliberately no `desktop` key at all: this is the shape the old code wrote.
    metrics: { url: URL_, direct: one(lcp), paid: one(lcp) },
    previous_metrics: null, previous_measured_at: null,
    measured_at: new Date().toISOString(),
  });

  it("re-measures a fresh row that predates the desktop pass", async () => {
    storeWithout(7200);
    await readSpeed(URL_, { wait: 5000 });
    expect(measure).toHaveBeenCalledWith(expect.stringContaining(PAID), "desktop");
  });

  /**
   * ⚠️ A PRESENT-BUT-NULL DESKTOP MEANS "TRIED, PSI FAILED". Treating that as incomplete would put
   * every page whose desktop pass genuinely fails into a permanent re-measurement loop.
   */
  it("leaves a fresh row alone when desktop was measured and came back empty", async () => {
    rows.set(URL_, {
      url: URL_,
      metrics: { url: URL_, direct: one(7200), paid: one(7200), desktop: null },
      previous_metrics: null, previous_measured_at: null,
      measured_at: new Date().toISOString(),
    });
    const out = await readSpeed(URL_);
    expect(measure).not.toHaveBeenCalled();
    expect(lcp(out)).toBe(7200);
  });
});
