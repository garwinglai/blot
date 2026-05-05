import { describe, it, expect } from "vitest";
import { resolveCampaignFetchTarget } from "../resolveCampaignFetchTarget";

const UUID = "f29df71c-3d77-4bd3-b673-6e5cab8e9aa9";
const META_ID = "120210000000000000";

describe("resolveCampaignFetchTarget", () => {
  describe("direct Meta numeric ID (no UUID lookup)", () => {
    it("passes through the Meta ID, never a draft", () => {
      const r = resolveCampaignFetchTarget(META_ID, null);
      expect(r).toEqual({ isUuid: false, metaIdForFetch: META_ID, isDraft: false });
    });

    it("ignores any dbRecord input (path used for direct Meta links)", () => {
      const r = resolveCampaignFetchTarget(META_ID, { id: UUID, meta_campaign_id: "9999" });
      expect(r.metaIdForFetch).toBe(META_ID);
      expect(r.isDraft).toBe(false);
    });
  });

  describe("UUID with meta_campaign_id stored (pushed campaign — the bug fix)", () => {
    it("resolves to the stored Meta ID", () => {
      const r = resolveCampaignFetchTarget(UUID, { id: UUID, meta_campaign_id: META_ID });
      expect(r).toEqual({ isUuid: true, metaIdForFetch: META_ID, isDraft: false });
    });

    it("does NOT mark as draft (downstream loads live Meta data)", () => {
      const r = resolveCampaignFetchTarget(UUID, { id: UUID, meta_campaign_id: META_ID });
      expect(r.isDraft).toBe(false);
    });
  });

  describe("UUID with no meta_campaign_id (true draft)", () => {
    it("skips Meta fetch and marks as draft", () => {
      const r = resolveCampaignFetchTarget(UUID, { id: UUID, meta_campaign_id: null });
      expect(r).toEqual({ isUuid: true, metaIdForFetch: null, isDraft: true });
    });

    it("treats undefined meta_campaign_id same as null", () => {
      const r = resolveCampaignFetchTarget(UUID, { id: UUID });
      expect(r.metaIdForFetch).toBeNull();
      expect(r.isDraft).toBe(true);
    });

    it("treats empty string meta_campaign_id as missing", () => {
      const r = resolveCampaignFetchTarget(UUID, { id: UUID, meta_campaign_id: "" });
      expect(r.metaIdForFetch).toBeNull();
      expect(r.isDraft).toBe(true);
    });
  });

  describe("UUID with no dbRecord yet (initial render before useCampaigns resolves)", () => {
    // Caller is responsible for gating rendering on a separate isLoading
    // signal so the wizard view doesn't briefly flash. The resolver itself
    // returns a coherent "treat as draft" state — once dbRecord arrives,
    // the resolver re-runs and may flip isDraft to false.
    it("returns isDraft=true with metaIdForFetch=null while dbRecord is still null", () => {
      const r = resolveCampaignFetchTarget(UUID, null);
      expect(r.isUuid).toBe(true);
      expect(r.metaIdForFetch).toBeNull();
      expect(r.isDraft).toBe(true);
    });
  });

  describe("invalid input shapes", () => {
    it("treats null campaignId as not-UUID, metaIdForFetch=null", () => {
      const r = resolveCampaignFetchTarget(null, null);
      expect(r).toEqual({ isUuid: false, metaIdForFetch: null, isDraft: false });
    });

    it("treats undefined campaignId as not-UUID", () => {
      const r = resolveCampaignFetchTarget(undefined, null);
      expect(r.isUuid).toBe(false);
      expect(r.metaIdForFetch).toBeNull();
    });

    it("treats non-string campaignId as not-UUID", () => {
      const r = resolveCampaignFetchTarget(12345, null);
      expect(r.isUuid).toBe(false);
      expect(r.metaIdForFetch).toBe(12345);
    });

    it("treats malformed UUID-ish strings as direct ID, not UUID", () => {
      // Missing a hyphen — fails the regex
      const r = resolveCampaignFetchTarget("f29df71c3d77-4bd3-b673-6e5cab8e9aa9", null);
      expect(r.isUuid).toBe(false);
    });
  });

  describe("UUID case-insensitivity (Meta sometimes stores caps; be tolerant)", () => {
    it("recognises uppercase UUID format", () => {
      const r = resolveCampaignFetchTarget(UUID.toUpperCase(), { meta_campaign_id: META_ID });
      expect(r.isUuid).toBe(true);
      expect(r.metaIdForFetch).toBe(META_ID);
    });
  });
});
