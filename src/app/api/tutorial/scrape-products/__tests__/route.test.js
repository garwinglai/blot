/**
 * The scrape route has two callers now, and they want opposite things from the same
 * guard.
 *
 * ⚠️ THE TUTORIAL MUST STILL REFUSE. Someone who connected Shopify during onboarding
 * arrives with real products carrying real costs and margins; guessed rows scraped off
 * the storefront beside them are a downgrade dressed as help. That refusal is why the
 * guard exists.
 *
 * ⚠️ THE PRODUCTS PANEL MUST STILL RUN. Its Add menu replaced the Shopify option with
 * this on 2026-09-09, and its user is looking at their catalogue when they click — so
 * answering a deliberate click with silence is the wrong behaviour there. It passes
 * `allow_existing`, and the route dedupes by title so a second click cannot double the
 * list (scraped ids are minted from a timestamp, so nothing upserts).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const state = {
  business: { source_url: "https://acme.io", business_name: "Acme", business_description: "Yoga mats", industry: "Fashion & Apparel ecommerce" },
  existing: [],
  found: [],
  inserted: null,
  insertError: null,
  insertedRows: null,
};

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({
    user: { id: "u1" },
    error: null,
    supabase: {
      from: (table) => {
        if (table === "business_profiles") {
          return { select: () => ({ eq: () => ({ single: async () => ({ data: state.business }) }) }) };
        }
        // products: the existence read, then the insert
        return {
          select: () => ({ eq: async () => ({ data: state.existing }) }),
          insert: (rows) => {
            state.insertedRows = rows;
            return {
              select: async () => ({
                data: state.insertError ? null : rows.map((r, i) => ({ id: `p${i}`, title: r.title })),
                error: state.insertError,
              }),
            };
          },
        };
      },
    },
  }),
}));

vi.mock("@/lib/billing/creditGate", () => ({ spendGate: async () => null }));
vi.mock("@/lib/billing/usageContext", () => ({ runWithUsageMeter: async (_s, fn) => fn() }));
vi.mock("@/lib/utils/ssrf", () => ({ isBlockedUrl: () => false }));
vi.mock("@/services/assets", () => ({ saveImageToAssets: async () => ({ success: true }) }));
vi.mock("@/services/products/scrapeSiteProducts", () => ({
  scrapeSiteProducts: async () => state.found,
}));
vi.mock("@/services/products/scrapeSoftwareProduct", () => ({
  scrapeSoftwareProduct: async () => state.found[0] || null,
}));

const { POST } = await import("../route");

const req = (body) => ({ json: async () => (body === undefined ? Promise.reject(new Error("no body")) : body) });
const product = (title) => ({ title, description: null, url: "https://acme.io/p", priceCents: 100, imageUrl: null });

beforeEach(() => {
  state.existing = [];
  state.found = [];
  state.insertError = null;
  state.insertedRows = null;
});

describe("the tutorial's caller, which sends no body", () => {
  it("refuses to run over a catalogue that already exists", async () => {
    state.existing = [{ id: "x", title: "Real Shopify Product" }];
    state.found = [product("Scraped Thing")];
    const out = await (await POST(req(undefined))).json();
    expect(out.skipped).toBe("already_have");
    expect(out.count).toBe(0);
    expect(state.insertedRows).toBeNull();
  });

  it("runs normally on an empty catalogue", async () => {
    state.found = [product("Mat"), product("Block")];
    const out = await (await POST(req(undefined))).json();
    expect(out.count).toBe(2);
  });
});

describe("the products panel's caller, which passes allow_existing", () => {
  it("runs even though the catalogue already has rows", async () => {
    state.existing = [{ id: "x", title: "Existing Mat" }];
    state.found = [product("New Block")];
    const out = await (await POST(req({ allow_existing: true }))).json();
    expect(out.count).toBe(1);
  });

  it("drops a product whose title is already in the list", async () => {
    // ⚠️ A SECOND CLICK MUST NOT DOUBLE THE CATALOGUE. Scraped ids carry a timestamp,
    // so nothing upserts and the title is the only thing that can dedupe.
    state.existing = [{ id: "x", title: "Yoga Mat" }];
    state.found = [product("Yoga Mat"), product("Cork Block")];
    const out = await (await POST(req({ allow_existing: true }))).json();
    expect(out.count).toBe(1);
    expect(out.duplicates).toBe(1);
    expect(state.insertedRows.map((r) => r.title)).toEqual(["Cork Block"]);
  });

  it("matches a duplicate title regardless of case or padding", async () => {
    state.existing = [{ id: "x", title: "  yoga MAT " }];
    state.found = [product("Yoga Mat")];
    const out = await (await POST(req({ allow_existing: true }))).json();
    expect(out.count).toBe(0);
    expect(out.duplicates).toBe(1);
  });

  it("says nothing was new rather than reporting a failure", async () => {
    // The panel renders this distinction: "nothing new" and "found nothing" are
    // different situations and only one of them means the site could not be read.
    state.existing = [{ id: "x", title: "Yoga Mat" }];
    state.found = [product("Yoga Mat")];
    const res = await POST(req({ allow_existing: true }));
    expect(res.status).toBe(200);
    expect((await res.json()).duplicates).toBe(1);
  });
});

describe("what fails loudly", () => {
  it("422s when the business has no site on file", async () => {
    state.business = { source_url: null };
    const res = await POST(req({ allow_existing: true }));
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("no_site");
    state.business = { source_url: "https://acme.io", industry: "Fashion & Apparel ecommerce" };
  });
});
