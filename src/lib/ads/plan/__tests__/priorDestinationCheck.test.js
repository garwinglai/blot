/**
 * The lookup that decides whether there is a prior read worth trusting at all.
 *
 * Two things matter here: it finds the right page's record among the owner's plans, and it throws
 * that record away when the owner has SAID they changed the page. The owner's word is the only
 * signal that catches a fix which leaves the page's text identical, so dropping it would let a
 * "move the price above the fold" recommendation get confirmed as still-outstanding after they'd
 * already done it.
 */
import { describe, it, expect, vi } from "vitest";
import { findPriorDestinationCheck } from "../priorDestinationCheck";

const CHECKED_AT = "2026-08-06T10:00:00Z";
const check = (url, over = {}) => ({ url, status: "clean", checked_at: CHECKED_AT, content_hash: "h", findings: [], ...over });

// Minimal stand-in for the two queries the lookup makes, keyed by table.
function db({ plans = [], ledger = [] } = {}) {
  const calls = { ledger: null };
  return {
    calls,
    from(table) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: (_, v) => { calls.ledger = { ...calls.ledger, statuses: v }; return chain; },
        gt: (_, v) => { calls.ledger = { ...calls.ledger, since: v }; return chain; },
        not: () => chain,
        order: () => chain,
        limit: () => Promise.resolve({ data: table === "campaign_plans" ? plans : ledger, error: null }),
      };
      return chain;
    },
  };
}

const find = (client) => findPriorDestinationCheck(client, "u1", "https://shop.com/serum");

describe("finding the last read of a page", () => {
  it("returns the record for that page", async () => {
    const client = db({ plans: [{ plan_data: { destination_check: check("https://shop.com/serum") } }] });
    expect(await find(client)).toMatchObject({ url: "https://shop.com/serum", status: "clean" });
  });

  // Plans come back newest first, so the first match is the latest read of that page — a stale
  // record from three plans ago must not win over the one from yesterday.
  it("takes the most recent plan's record and ignores other pages", async () => {
    const client = db({
      plans: [
        { plan_data: { destination_check: check("https://shop.com/cream") } },
        { plan_data: { destination_check: check("https://shop.com/serum", { content_hash: "newest" }) } },
        { plan_data: { destination_check: check("https://shop.com/serum", { content_hash: "older" }) } },
      ],
    });
    expect((await find(client)).content_hash).toBe("newest");
  });

  it("returns null when this page has never been read", async () => {
    const client = db({ plans: [{ plan_data: { destination_check: check("https://other.com") } }] });
    expect(await find(client)).toBeNull();
  });

  it("returns null rather than throwing when the query fails", async () => {
    const client = { from: () => { throw new Error("db down"); } };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await find(client)).toBeNull();
    warn.mockRestore();
  });
});

describe("when the owner says they changed the page", () => {
  it("throws the record away if they marked a fix to THIS page done since", async () => {
    const client = db({
      plans: [{ plan_data: { destination_check: check("https://shop.com/serum") } }],
      ledger: [{ signal_data: { page_url: "https://shop.com/serum/" } }],
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await find(client)).toBeNull();
    info.mockRestore();
  });

  // Finishing an unrelated task is not news about this page, and treating it as news would spend
  // a page read every time the owner ticks anything off.
  it("keeps the record when the finished task was about a different page", async () => {
    const client = db({
      plans: [{ plan_data: { destination_check: check("https://shop.com/serum") } }],
      ledger: [{ signal_data: { page_url: "https://shop.com/cream" } }],
    });
    expect(await find(client)).toMatchObject({ url: "https://shop.com/serum" });
  });

  it("only counts resolutions after the read, and counts an answer as much as a tick", async () => {
    const client = db({ plans: [{ plan_data: { destination_check: check("https://shop.com/serum") } }] });
    await find(client);
    expect(client.calls.ledger).toEqual({ statuses: ["completed", "answered"], since: CHECKED_AT });
  });
});
