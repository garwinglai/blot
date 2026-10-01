/**
 * The brand kit's tab keys live in one place. BrandKitSection owns TABS, and
 * BrandKitPanel derives its deep-link Set from it. A hand-typed copy drifts
 * silently, because an unknown tab correctly falls back to Business.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { TABS } from "@/components/features/settings/BrandKitSection/BrandKitSection";

const PANEL = "src/components/features/platform/panels/BrandKitPanel.jsx";

describe("the tab list", () => {
  it("has no Images tab — the crawled pictures live in Creatives", () => {
    expect(TABS.map((t) => t.key)).not.toContain("images");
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
    // A literal array of quoted tab keys would drift from TABS.
    expect(source).not.toMatch(/CURRENT_TABS\s*=\s*new Set\(\[\s*"/);
  });

  it("still maps the two legacy keys onto their new homes", () => {
    // Old stored panelData points at tabs that were merged away. Losing these would
    // send a saved link to Business instead of where the user actually saved it.
    expect(source).toMatch(/creative:\s*"avatar"/);
    expect(source).toMatch(/voice:\s*"avatar"/);
    // Customer lists left the brand kit for Settings → Audiences (2026-09-30); the
    // workspace's resolvePanel sends old "audience"/"customers" links there.
    const workspace = readFileSync(join(process.cwd(), "src/contexts/WorkspaceContext.jsx"), "utf8");
    expect(workspace).toMatch(/panel === "brandkit" && \(data\?\.tab === "audience" \|\| data\?\.tab === "customers"\)/);
    expect(workspace).toMatch(/tab: "audiences"/);
    // Images was removed outright; a saved link to it belongs on Brand, not Business.
    expect(source).toMatch(/images:\s*"brand"/);
  });
});
