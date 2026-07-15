import { describe, it, expect, vi, beforeEach } from "vitest";

const requestMock = vi.fn();
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: requestMock }),
}));

import { searchAdInterests } from "../searchInterests";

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
