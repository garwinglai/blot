import { describe, it, expect, vi, beforeEach } from "vitest";

const requestMock = vi.fn();
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: requestMock }),
}));

import { searchAdInterests, resolveInterestNames } from "../searchInterests";

beforeEach(() => requestMock.mockReset());

describe("searchAdInterests", () => {
  it("returns [] for a blank query or missing token without calling Meta", async () => {
    expect(await searchAdInterests("token", "  ")).toEqual([]);
    expect(await searchAdInterests("", "yoga")).toEqual([]);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("maps id/name and formats audience-size bounds into a reach string", async () => {
    requestMock.mockResolvedValue({
      data: [
        { id: 6003, name: "Yoga", audience_size_lower_bound: 1_200_000, audience_size_upper_bound: 1_500_000, path: ["Interests", "Fitness", "Yoga"] },
        { id: 6004, name: "Running", audience_size_lower_bound: 800, audience_size_upper_bound: 800 },
        { name: "No id — dropped" },
      ],
    });
    const out = await searchAdInterests("token", "yoga");
    expect(out).toEqual([
      { id: "6003", name: "Yoga", reach: "1.2M–1.5M people", path: "Interests › Fitness › Yoga" },
      { id: "6004", name: "Running", reach: "800 people", path: null },
    ]);
    expect(requestMock).toHaveBeenCalledWith("/search", { params: { type: "adinterest", q: "yoga", limit: "25" } });
  });

  it("tolerates a missing data array", async () => {
    requestMock.mockResolvedValue({});
    expect(await searchAdInterests("token", "yoga")).toEqual([]);
  });
});

describe("resolveInterestNames", () => {
  it("resolves names to {id,name}, preferring an exact match and deduping", async () => {
    requestMock
      // "Yoga" → exact match wins over the first row
      .mockResolvedValueOnce({ data: [{ id: 1, name: "Yoga clothing" }, { id: 2, name: "Yoga" }] })
      // "pilates" → no exact match, take the first
      .mockResolvedValueOnce({ data: [{ id: 3, name: "Pilates (fitness)" }] })
      // duplicate id → dropped
      .mockResolvedValueOnce({ data: [{ id: 2, name: "Yoga" }] });
    const out = await resolveInterestNames("token", ["Yoga", "pilates", "yoga again"]);
    expect(out).toEqual([{ id: "2", name: "Yoga" }, { id: "3", name: "Pilates (fitness)" }]);
  });

  it("fails open: a name that errors or finds nothing is skipped, never throws", async () => {
    requestMock
      .mockRejectedValueOnce(new Error("meta down"))
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [{ id: 9, name: "Camping" }] });
    const out = await resolveInterestNames("token", ["bad", "empty", "camping"]);
    expect(out).toEqual([{ id: "9", name: "Camping" }]);
  });

  it("returns [] with no token or a non-array", async () => {
    expect(await resolveInterestNames("", ["Yoga"])).toEqual([]);
    expect(await resolveInterestNames("token", null)).toEqual([]);
    expect(requestMock).not.toHaveBeenCalled();
  });
});
