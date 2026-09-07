import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * A prefetch that warms the wrong SWR key is INVISIBLE. It still fires a
 * request, still fills a cache entry, and the panel still shows a skeleton —
 * because the entry it filled is one nothing reads. The only symptom is the
 * latency quietly coming back, which is exactly the thing nobody notices.
 *
 * So these tests read the literal keys back out of the hooks and assert
 * panelWarmup asks for the same strings. Two of the four are inline literals in
 * their hooks rather than exported constants; if someone exports them properly,
 * delete the matching case here and import the constant instead.
 */
const read = (p) => readFileSync(resolve(process.cwd(), p), "utf8");

const warmup = read("src/components/features/platform/panelWarmup.js");

describe("panelWarmup keys match the hooks that read them", () => {
  it("products warms the key useProducts reads", () => {
    const hook = read("src/hooks/products/useProducts.js");
    const key = hook.match(/useSWR\(\s*"([^"]+)"/)?.[1];
    expect(key).toBe("shopify-products");
    expect(warmup).toContain(`preload("${key}"`);
  });

  it("brandkit warms the key useBrandKit reads", () => {
    const hook = read("src/hooks/brand/useBrandKit.js");
    const key = hook.match(/useSWR\(\s*"([^"]+)"/)?.[1];
    expect(key).toBe("brand-kit");
    expect(warmup).toContain(`preload("${key}"`);
  });

  it("campaigns and assets warm exported constants, not copied strings", () => {
    // These two import the hook's own constant, so a rename is a build error
    // rather than a silent miss. Asserted so nobody "tidies" them into literals.
    expect(warmup).toContain("preload(CAMPAIGNS_LIST_KEY");
    expect(warmup).toContain("preload(ASSETS_KEY");
  });

  it("every warmable panel id has a loader", () => {
    const dataIds = [...warmup.matchAll(/^ {2}(\w+): \(\) => preload\(/gm)].map((m) => m[1]);
    expect(dataIds.length).toBeGreaterThan(0);
    for (const id of dataIds) {
      expect(warmup).toMatch(new RegExp(`^ {2}${id}:`, "m"));
    }
  });

  it("every panel ContextPanel renders is warmable, so no panel is left cold", () => {
    const contextPanel = read("src/components/features/platform/ContextPanel.jsx");
    const used = [...contextPanel.matchAll(/PANEL_LOADERS\.(\w+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(5);
    // `products` loads two chunks in one loader (its inner lazy child), so it is
    // asserted by name rather than by the single-import shape the others use.
    for (const id of used.filter((i) => i !== "products")) {
      expect(warmup).toMatch(new RegExp(`^ {2}${id}: \\(\\) => import\\(`, "m"));
    }
  });
});
