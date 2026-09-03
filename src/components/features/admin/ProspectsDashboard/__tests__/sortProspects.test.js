import { describe, it, expect } from "vitest";
import { sortProspects, defaultDir, COLUMNS } from "../sortProspects";

const row = (o) => ({ page_name: "X", page_likes: 0, instagram_handle: null, contacted: false, ...o });

describe("defaultDir", () => {
  it("opens names A-Z but numbers and checkboxes biggest/ticked first", () => {
    expect(defaultDir("page_name")).toBe("asc");
    expect(defaultDir("page_likes")).toBe("desc");
    expect(defaultDir("contacted")).toBe("desc");
  });
});

describe("sortProspects", () => {
  it("sorts page likes numerically, not as strings", () => {
    const rows = [row({ page_name: "A", page_likes: 9 }), row({ page_name: "B", page_likes: 100 })];
    expect(sortProspects(rows, "page_likes", "desc").map((r) => r.page_name)).toEqual(["B", "A"]);
  });

  it("puts unknown page likes last in BOTH directions", () => {
    const rows = [row({ page_name: "none", page_likes: null }), row({ page_name: "has", page_likes: 5 })];
    // An unknown is not "the smallest" — it is absent, and absent sorts last.
    expect(sortProspects(rows, "page_likes", "desc")[1].page_name).toBe("none");
    expect(sortProspects(rows, "page_likes", "asc")[1].page_name).toBe("none");
  });

  it("sorts Instagram into three bands: handle, looked-and-none, never checked", () => {
    const rows = [
      row({ page_name: "never", instagram_handle: null }),
      row({ page_name: "none", instagram_handle: "" }),
      row({ page_name: "has", instagram_handle: "brand" }),
    ];
    expect(sortProspects(rows, "instagram_handle", "desc").map((r) => r.page_name))
      .toEqual(["has", "none", "never"]);
  });

  it("sorts checkboxes with ticked first on a desc click", () => {
    const rows = [row({ page_name: "no", contacted: false }), row({ page_name: "yes", contacted: true })];
    expect(sortProspects(rows, "contacted", "desc")[0].page_name).toBe("yes");
  });

  it("breaks ties by name so the order never jitters between renders", () => {
    const rows = [row({ page_name: "Zeta", page_likes: 5 }), row({ page_name: "Alpha", page_likes: 5 })];
    expect(sortProspects(rows, "page_likes", "desc").map((r) => r.page_name)).toEqual(["Alpha", "Zeta"]);
  });

  it("leaves stored order alone for the # column", () => {
    const rows = [row({ page_name: "first" }), row({ page_name: "second" })];
    expect(sortProspects(rows, "index", "asc").map((r) => r.page_name)).toEqual(["first", "second"]);
  });

  it("does not mutate the array it was handed", () => {
    const rows = [row({ page_name: "B", page_likes: 1 }), row({ page_name: "A", page_likes: 2 })];
    sortProspects(rows, "page_likes", "desc");
    expect(rows.map((r) => r.page_name)).toEqual(["B", "A"]);
  });

  it("declares every checkbox column the user asked for", () => {
    const keys = COLUMNS.map((c) => c.key);
    expect(keys).toContain("contacted");
    expect(keys).toContain("contacted_linkedin");
    expect(keys).toContain("contacted_instagram");
    expect(keys).toContain("contacted_tiktok");
    // The ad library cell is a link; sorting it would mean nothing.
    expect(COLUMNS.find((c) => c.key === "adlib").sortable).toBe(false);
  });
});
