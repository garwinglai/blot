/**
 * The brand kit's tab keys live in one place.
 *
 * ⚠️ THEY USED TO LIVE IN TWO, AND IT DRIFTED THE FIRST TIME A TAB WAS ADDED. BrandKitSection
 * owns TABS; BrandKitPanel kept a hand-written Set of the same keys to decide whether a stored
 * deep link is still valid. When "images" was added on 2026-09-09 the second copy did not know
 * about it, so `?tab=images` would have fallen through to Business — silently, with nothing to
 * catch it, because falling back is the correct behaviour for a genuinely dead link.
 *
 * The panel derives its Set from TABS now. This test is what stops someone re-typing it.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { TABS } from "@/components/features/settings/BrandKitSection/BrandKitSection";

const PANEL = "src/components/features/platform/panels/BrandKitPanel.jsx";

describe("the tab list", () => {
  it("includes Images, so what the crawl saved is reachable", () => {
    expect(TABS.map((t) => t.key)).toContain("images");
  });

  it("has a label for every key and no duplicates", () => {
    const keys = TABS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of TABS) expect(t.label, t.key).toBeTruthy();
  });
});

describe("the panel's deep-link guard", () => {
  const source = readFileSync(PANEL, "utf8");

  it("derives its valid keys from TABS rather than repeating them", () => {
    expect(source).toMatch(/CURRENT_TABS\s*=\s*new Set\(TABS\.map/);
  });

  it("keeps no hand-written copy of the key list", () => {
    // A literal array of quoted tab keys next to CURRENT_TABS is the exact drift
    // this replaced. Catching the shape is cheaper than catching it after a deep
    // link starts landing on the wrong tab.
    expect(source).not.toMatch(/CURRENT_TABS\s*=\s*new Set\(\[\s*"/);
  });

  it("still maps the two legacy keys onto their new homes", () => {
    // Old stored panelData points at tabs that were merged away. Losing these would
    // send a saved link to Business instead of where the user actually saved it.
    expect(source).toMatch(/creative:\s*"voice"/);
    expect(source).toMatch(/customers:\s*"audience"/);
  });
});
