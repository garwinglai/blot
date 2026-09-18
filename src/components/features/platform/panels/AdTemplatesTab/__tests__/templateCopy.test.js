import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { templateRefPayload } from "../templateRef";

const src = (p) => readFileSync(join(process.cwd(), p), "utf8");

const card = src("src/components/features/platform/panels/AdTemplatesTab/TemplateCard.jsx");
const tab = src("src/components/features/platform/panels/AdTemplatesTab/AdTemplatesTab.jsx");
const drop = src("src/components/features/chat/ChatInput/hooks/useChatInputDrop.js");
const input = src("src/components/features/chat/ChatInput/hooks/useChatInput.js");

/**
 * Source-text assertions, because this suite has no DOM. The hand-off fails
 * silently: a template that attaches nothing still renders a full grid.
 */
describe("copying an ad template into chat", () => {
  const template = { id: "home-living-08", shot: "Before and after", aspect: "1:1", alt: "x" };

  /**
   * ⚠️ `source` picks the storage path in the drop hook and the prompt wording in
   * the composer. Without it the payload is handled as a competitor ad, and the
   * store 403s on the Meta host allowlist.
   */
  it("marks the payload as a template", () => {
    expect(templateRefPayload(template).source).toBe("template");
  });

  /**
   * Row ids are `ref:${id}`, shared with research ads. An unprefixed template id
   * can collide with one and be dropped as a duplicate.
   */
  it("namespaces the id away from research ads", () => {
    expect(templateRefPayload(template).id).toBe("tpl:home-living-08");
  });

  /**
   * One same-origin public path in all three fields, so the composer thumbnail
   * paints from the cache the grid already filled.
   */
  it("carries the public path as source, fetch and preview", () => {
    const p = templateRefPayload(template);
    expect(p.sourceUrl).toBe("/ad-templates/home-living-08.webp");
    expect(p.fetchUrl).toBe(p.sourceUrl);
    expect(p.previewUrl).toBe(p.sourceUrl);
  });

  /** The #token names the shot, not the file — "#home-living-08" tells nobody anything. */
  it("names the token after the shot", () => {
    expect(templateRefPayload(template).name).toBe("Before and after");
  });

  /**
   * The drop branch accepts both sources. A template that falls through to the
   * asset branch attaches nothing and reports no error.
   */
  it("accepts a dragged template, not only a research ad", () => {
    expect(drop).toContain('parsed.source === "research" || parsed.source === "template"');
  });

  /**
   * ⚠️ Security boundary. The JSON branch of /api/chat/reference-upload fetches
   * server-side and is host-allowlisted to Meta's CDN to prevent SSRF. Templates
   * upload as multipart. Do not widen that allowlist to fit a template.
   */
  it("stores a template as an upload rather than a url the server fetches", () => {
    expect(drop).toContain('ad.source === "template"');
    expect(drop).toContain("postTemplateFile(ad.fetchUrl, name)");
    expect(drop).toContain('body.append("file"');
    // Competitor ads still take the server-side fetch.
    expect(drop).toContain("body: JSON.stringify({ url: ad.sourceUrl || ad.fetchUrl, name })");
  });

  /**
   * ⚠️ The "@" must be the last character and the "#token" must be in the text.
   * parseInput only opens the product picker when nothing follows the trigger,
   * and the token is the selection at submit.
   */
  it("writes an ask that opens the product picker and carries the image", () => {
    expect(input).toContain("`Replicate this ad #${name} with my own product and branding, same layout @`");
  });

  /**
   * The ask uses replicate_ad's vocabulary. "same layout" settles `fidelity`
   * without a clarifying turn, and "my own product and branding" keeps the
   * source brand out of the result.
   */
  it("asks in the replication tool's own words", () => {
    const ask = input.match(/`Replicate this ad[^`]*`/)?.[0] || "";
    expect(ask).toContain("same layout");
    expect(ask).toContain("my own product and branding");
    // The two invariants: the token is in the text and "@" is the last character.
    expect(ask).toContain("#${name}");
    expect(ask.trimEnd().endsWith("@`") || ask.endsWith("@`")).toBe(true);
  });

  /** The hover label is the only thing that names the card's primary action. */
  it("tells the owner what a click does", () => {
    expect(card).toContain("Copy this template");
    expect(card).toContain('role="button"');
    expect(card).toContain("cursor-pointer");
  });

  /** Keyboard parity with CompetitorAdCard: the card is reachable and activatable. */
  it("is operable by keyboard", () => {
    expect(card).toContain("tabIndex={0}");
    expect(card).toContain('e.key === "Enter"');
  });

  /** One payload builder for click and drag, so the two cannot drift. */
  it("uses the same payload for the click and the drag", () => {
    expect(card).toContain("templateRefPayload(template)");
    expect(tab).toContain("templateRefPayload(template)");
  });

  /**
   * The flight is cosmetic. It starts before the attach and nothing about the
   * copy depends on it.
   */
  it("flies the template to the composer without gating the copy on it", () => {
    const fn = tab.slice(tab.indexOf("const copyToChat"), tab.indexOf("// The library itself is empty"));
    expect(fn).toContain('matchMedia?.("(prefers-reduced-motion: reduce)")');
    // Keyboard activation on a card that never laid out has no rect, and must
    // still copy.
    expect(fn).toContain("if (rect && stillMoves)");
    expect(fn.indexOf("setFlight")).toBeLessThan(fn.indexOf("setAdToCopy"));
    expect(tab).toContain("<AdFlightOverlay flight={flight} onDone={clearFlight} />");
  });

  /** The flight starts from the media rect, so the flyer excludes the caption. */
  it("starts the flight from the creative", () => {
    expect(card).toContain("mediaRef.current?.getBoundingClientRect()");
    expect(card).toContain('<div className="relative" ref={mediaRef}>');
  });

  /** The instruction line is styled like the Ad Library's, so both grids read as one rule. */
  it("draws the instruction the way the Ad Library does", () => {
    const row = tab.slice(tab.indexOf("Click a template to copy") - 400, tab.indexOf("Click a template to copy"));
    expect(row).toContain("text-ink");
    expect(row).toContain("font-medium");
    expect(row).toContain("CursorArrowRaysIcon");
  });

  /**
   * A second copy replaces the previous ad, because the click rewrites the whole
   * prompt and drops the old #token. Only other ads are replaced, never the
   * owner's library assets.
   */
  it("swaps the previous ad out on the next copy", () => {
    expect(input).toContain("{ insertMention: false, replace: true }");
    expect(drop).toContain("prev.filter((i) => !i.isReference)");
  });

  /** The drag appends a token per ad, so replace stays opt-in. */
  it("keeps the drag additive", () => {
    expect(drop).toContain("replace = false");
  });

  /** Deleting an ad's token removes its thumbnail from the row. */
  it("drops an ad from the row when its token is deleted", () => {
    expect(drop).toContain("fromMention: true");
    expect(input).toContain("prev.filter((i) => !i.fromMention || orderedIds.includes(i.id))");
  });

  /**
   * Pruning is scoped by `fromMention`, not `isReference`. The owner's own
   * uploads leave the row only through its X.
   */
  it("leaves the owner's own images alone", () => {
    const prune = input.slice(input.indexOf("REVERSE SYNC"), input.indexOf("}, [value, draftImages, products]"));
    // Match the predicate line, not the surrounding prose, which may name isReference.
    const predicate = prune.split("\n").find((l) => l.includes("prev.filter(")) || "";
    expect(predicate).toContain("!i.fromMention");
    expect(predicate).not.toContain("isReference");
  });

  /**
   * Sending empties the row in the same batch as setValue(""), so the
   * reverse-sync sees an empty row instead of reading the cleared text as
   * "every token deleted". The reference itself is safe either way: the payload
   * is built from `selected` BEFORE any of that state is cleared, and the image
   * then lives on the sent message's own bubble.
   */
  it("does not bin the reference on send", () => {
    expect(input).toContain('setValue("")');
    expect(input).toContain("setDraftImages([])");
    expect(input.indexOf("buildProductImages(selected)")).toBeLessThan(
      input.indexOf("setDraftImages([])"),
    );
  });

  /**
   * The grid uses container queries because the panel width is independent of
   * the viewport. Its steps are pinned to AdLibraryTab's so both grids reflow
   * together.
   */
  it("reflows on its own width, on the Ad Library's steps", () => {
    const ladder = /columns-1 @min-\[360px\]:columns-2 @min-\[520px\]:columns-3 @min-\[860px\]:columns-4/;
    const adLibrary = src("src/components/features/platform/panels/ResearchPanel/AdLibraryTab.jsx");
    expect(tab).toMatch(ladder);
    expect(adLibrary).toMatch(ladder);
    // A container query with no container silently never matches, leaving one column.
    expect(tab).toContain("@container");
    // Check the class line, not the file, so explanatory prose cannot fail it.
    const grid = tab.split("\n").find((l) => l.includes("columns-1 @min-")) || "";
    expect(grid).not.toContain("lg:columns");
  });
});
