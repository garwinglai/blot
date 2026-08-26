/**
 * Regression cover for the failure that left campaign_metrics_daily empty for every
 * user while the sync cron reported success.
 *
 * The chain was: the campaign-level insights call never requested campaign_id →
 * transformCoreRow produced entity_id undefined → that column is NOT NULL → Postgres
 * rejected the WHOLE batch, taking the valid ad-set and ad rows with it → the upsert
 * helper only console.error'd → the cron logged ok → the empty ledger pinned
 * resolveSyncWindow to first-run, so it re-pulled the same poison rows forever.
 *
 * Two invariants keep it from coming back: a campaign-grain row must be identifiable,
 * and one unfilable row must cost one row rather than the batch.
 */
import { describe, it, expect } from "vitest";
import {
  transformCoreRow, dedupeRowsByKey, ledgerRowKey, breakdownRowKey,
} from "../transformMetrics";

const insight = (over = {}) => ({
  dateStart: "2026-08-24",
  spend: 5000,
  impressions: 1000,
  clicks: 40,
  actions: [],
  ...over,
});

describe("transformCoreRow — every grain must be identifiable", () => {
  it("files a campaign-grain row under its campaign id", () => {
    const row = transformCoreRow(insight({ campaignId: "camp_1" }), "u1", "campaign");
    expect(row.entity_id).toBe("camp_1");
    expect(row.campaign_id).toBe("camp_1");
  });

  it("prefers the finest id available at ad-set and ad grain", () => {
    const adset = transformCoreRow(insight({ campaignId: "camp_1", adsetId: "as_1" }), "u1", "adset");
    expect(adset.entity_id).toBe("as_1");
    expect(adset.campaign_id).toBe("camp_1");

    const ad = transformCoreRow(insight({ campaignId: "camp_1", adsetId: "as_1", adId: "ad_1" }), "u1", "ad");
    expect(ad.entity_id).toBe("ad_1");
    expect(ad.campaign_id).toBe("camp_1");
  });

  it("leaves entity_id empty when Meta returned no id at all (the poison row)", () => {
    // What the campaign-level call actually returned before campaign_id was requested.
    const row = transformCoreRow(insight(), "u1", "campaign");
    expect(row.entity_id).toBeFalsy();
    expect(ledgerRowKey(row)).toBeNull(); // → dropped, not shipped
  });
});

describe("dedupeRowsByKey — one bad row costs one row, not the batch", () => {
  it("drops unidentifiable rows and keeps the rest", () => {
    const good = transformCoreRow(insight({ campaignId: "camp_1" }), "u1", "campaign");
    const alsoGood = transformCoreRow(insight({ campaignId: "camp_1", adId: "ad_1" }), "u1", "ad");
    const poison = transformCoreRow(insight(), "u1", "campaign"); // no ids

    const { rows, dropped } = dedupeRowsByKey([good, poison, alsoGood], ledgerRowKey);
    expect(rows).toHaveLength(2);
    expect(dropped).toHaveLength(1);
    expect(rows.map((r) => r.entity_id).sort()).toEqual(["ad_1", "camp_1"]);
  });

  it("drops undated rows — a ledger fact must be dated", () => {
    const undated = transformCoreRow(insight({ dateStart: undefined, campaignId: "camp_1" }), "u1", "campaign");
    const { rows, dropped } = dedupeRowsByKey([undated], ledgerRowKey);
    expect(rows).toHaveLength(0);
    expect(dropped).toHaveLength(1);
  });

  it("collapses a repeated key, last write wins", () => {
    // Postgres rejects a whole upsert that touches one row twice
    // ("cannot affect row a second time"), so the batch must be unique on its key.
    const first = transformCoreRow(insight({ campaignId: "camp_1", spend: 100 }), "u1", "campaign");
    const second = transformCoreRow(insight({ campaignId: "camp_1", spend: 900 }), "u1", "campaign");

    const { rows, dropped } = dedupeRowsByKey([first, second], ledgerRowKey);
    expect(rows).toHaveLength(1);
    expect(rows[0].spend_cents).toBe(900);
    expect(dropped).toHaveLength(0);
  });

  it("keeps rows that differ only by grain", () => {
    // Same campaign, same day, three grains — all distinct keys.
    const batch = [
      transformCoreRow(insight({ campaignId: "c" }), "u1", "campaign"),
      transformCoreRow(insight({ campaignId: "c", adsetId: "as" }), "u1", "adset"),
      transformCoreRow(insight({ campaignId: "c", adsetId: "as", adId: "ad" }), "u1", "ad"),
    ];
    expect(dedupeRowsByKey(batch, ledgerRowKey).rows).toHaveLength(3);
  });
});

describe("breakdownRowKey", () => {
  const br = (over = {}) => ({
    date: "2026-08-24", entity_type: "campaign", entity_id: "camp_1",
    breakdown_type: "placement", breakdown_value: "facebook", ...over,
  });

  it("separates rows by breakdown type and value", () => {
    const rows = [br(), br({ breakdown_value: "instagram" }), br({ breakdown_type: "device", breakdown_value: "mobile" })];
    expect(dedupeRowsByKey(rows, breakdownRowKey).rows).toHaveLength(3);
  });

  it("drops a row with no entity_id — what an account-level fetch returns", () => {
    const { rows, dropped } = dedupeRowsByKey([br({ entity_id: null })], breakdownRowKey);
    expect(rows).toHaveLength(0);
    expect(dropped).toHaveLength(1);
  });
});
