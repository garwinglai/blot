import { describe, it, expect, vi, beforeEach } from "vitest";

const measure = vi.fn();
let rows = new Map();

vi.mock("@/services/analysis/onDemand/pageSpeed", () => ({ measureUrl: (...a) => measure(...a) }));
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
const reading = (lcp) => ({ url: URL_, strategy: "mobile", source: "one simulated mobile run", field: null, lab: { largest_contentful_paint_ms: lcp } });
const store = (lcp, agoMs = 0, prev = null) => rows.set(URL_, {
  url: URL_, metrics: reading(lcp),
  previous_metrics: prev ? reading(prev) : null, previous_measured_at: prev ? "2026-08-01T00:00:00Z" : null,
  measured_at: new Date(Date.now() - agoMs).toISOString(),
});

beforeEach(() => {
  rows = new Map();
  clearInFlight();
  measure.mockReset();
  measure.mockImplementation(async () => reading(2100));
});

describe("a stored reading answers instantly", () => {
  it("serves a fresh row without measuring", async () => {
    store(7200);
    const out = await readSpeed(URL_);
    expect(measure).not.toHaveBeenCalled();
    expect(out.lab.largest_contentful_paint_ms).toBe(7200);
    expect(out.stale).toBe(false);
  });

  /** ⚠️ A stale reading beats a spinner. A page's load profile does not move hourly. */
  it("serves a stale row immediately and refreshes behind it", async () => {
    store(7200, SPEED_TTL_MS + 1000);
    const out = await readSpeed(URL_);
    expect(out.lab.largest_contentful_paint_ms).toBe(7200);
    expect(out.stale).toBe(true);
    expect(out.refreshing).toBe(true);
    expect(measure).toHaveBeenCalledOnce();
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
    expect(measure).toHaveBeenCalledOnce();
    expect(out.lab.largest_contentful_paint_ms).toBe(2100);
  });

  it("keeps the pre-fix reading so the report can show the change", async () => {
    store(7200);
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 });
    expect(out.previous.lab.largest_contentful_paint_ms).toBe(7200);
  });

  /** A re-check that runs long must label what it hands back, never imply it is new. */
  it("falls back to the stored reading, marked refreshing, when the measurement runs long", async () => {
    store(7200);
    measure.mockImplementation(() => new Promise((r) => setTimeout(() => r(reading(2100)), 200)));
    const out = await readSpeed(URL_, { forceFresh: true, wait: 10 });
    expect(out.lab.largest_contentful_paint_ms).toBe(7200);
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
    measure.mockImplementation(async () => reading(7300)); // ~1%, jitter
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 });
    expect(out.previous.lab.largest_contentful_paint_ms).toBe(2000);
  });

  it("shifts it when the page genuinely moved", async () => {
    store(7200, 0, 2000);
    const out = await readSpeed(URL_, { forceFresh: true, wait: 5000 }); // 2100ms, a real fix
    expect(out.previous.lab.largest_contentful_paint_ms).toBe(7200);
  });
});

describe("nothing stored yet", () => {
  it("returns null rather than blocking when the caller cannot wait", async () => {
    expect(await readSpeed(URL_)).toBe(null);
  });

  it("measures and answers when the caller can wait", async () => {
    const out = await readSpeed(URL_, { wait: 5000 });
    expect(out.lab.largest_contentful_paint_ms).toBe(2100);
  });

  it("makes one request when several callers arrive together", async () => {
    measure.mockImplementation(() => new Promise((r) => setTimeout(() => r(reading(2100)), 30)));
    await Promise.all([readSpeed(URL_, { wait: 5000 }), readSpeed(URL_, { wait: 5000 }), readSpeed(URL_, { wait: 5000 })]);
    expect(measure).toHaveBeenCalledOnce();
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
    expect(rows.has(URL_)).toBe(true);
  });

  it("shares one row between the two spellings", async () => {
    store(7200);
    const out = await readSpeed("blot.dev");
    expect(out.lab.largest_contentful_paint_ms).toBe(7200);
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
    await vi.waitFor(() => expect(measure).toHaveBeenCalledOnce());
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
    await vi.waitFor(() => expect(measure).toHaveBeenCalledOnce());
  });
});
