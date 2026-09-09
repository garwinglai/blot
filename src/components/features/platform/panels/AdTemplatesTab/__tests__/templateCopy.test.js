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
 * ⚠️ SOURCE-TEXT ASSERTIONS, BECAUSE THERE IS NO DOM IN THIS SUITE (see
 * project_ui_input_label_association — jsdom is not installed). What is guarded
 * here is a hand-off that fails SILENTLY in every direction: a template that
 * attaches nothing still renders a perfect grid, and the owner only finds out
 * when Blot builds someone else's product.
 */
describe("copying an ad template into chat", () => {
  const template = { id: "home-living-08", shot: "Before and after", aspect: "1:1", alt: "x" };

  /**
   * ⚠️ `source` IS READ BY TWO FILES AND MEANS SOMETHING DIFFERENT IN EACH. The
   * drop hook reads it to pick how the bytes are stored; the composer reads it to
   * pick the wording of the prompt. Drop the field and the payload is silently
   * handled as a competitor ad — the store 403s on the Meta host allowlist and
   * the composer writes "copy this competitor ad" about our own template.
   */
  it("marks the payload as a template", () => {
    expect(templateRefPayload(template).source).toBe("template");
  });

  /**
   * ⚠️ THE ROW ID IS `ref:${id}`, SHARED WITH RESEARCH ADS. Without a prefix a
   * template id and a research ad id can collide in one composer, and the second
   * attach is dropped as a duplicate of the first.
   */
  it("namespaces the id away from research ads", () => {
    expect(templateRefPayload(template).id).toBe("tpl:home-living-08");
  });

  /**
   * The url is a same-origin public path — no CDN, no signed url, no expiry. All
   * three fields point at it, which is what lets the composer's thumbnail paint
   * from the cache the grid already filled.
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
   * ⚠️ THE DROP BRANCH MUST ACCEPT BOTH SOURCES. It read `=== "research"` only,
   * so a dragged template fell through to the asset branch, failed its
   * `url && name` guard, and returned with no row, no token and no error. Click
   * worked, drag did nothing.
   */
  it("accepts a dragged template, not only a research ad", () => {
    expect(drop).toContain('parsed.source === "research" || parsed.source === "template"');
  });

  /**
   * ⚠️ MULTIPART FOR TEMPLATES, AND THIS IS A SECURITY BOUNDARY. The JSON branch
   * of /api/chat/reference-upload fetches server-side and is host-allowlisted to
   * Meta's CDN because a route that fetches any url it is handed is an SSRF hole.
   * If this ever becomes the JSON path, the fix is NOT to widen that allowlist.
   */
  it("stores a template as an upload rather than a url the server fetches", () => {
    expect(drop).toContain('ad.source === "template"');
    expect(drop).toContain("postTemplateFile(ad.fetchUrl, name)");
    expect(drop).toContain('body.append("file"');
    // The competitor path is untouched: still one server-side round trip.
    expect(drop).toContain("body: JSON.stringify({ url: ad.sourceUrl || ad.fetchUrl, name })");
  });

  /**
   * ⚠️ THE "@" MUST BE THE LAST CHARACTER and the "#token" must be in the text —
   * the same two invariants the competitor ask has. parseInput only opens the
   * product picker when nothing follows the trigger, and the token IS the
   * selection at submit.
   */
  it("writes an ask that opens the product picker and carries the image", () => {
    expect(input).toContain("`Replicate this ad #${name} with my own product and branding, same layout @`");
  });

  /**
   * ⚠️ IT IS WRITTEN IN replicate_ad's VOCABULARY, WHICH IS THE ONLY TOOL THAT
   * CAN ANSWER IT. That tool's description is built around "replicate this ad
   * with my product" and names the phrases that settle `fidelity` without
   * stopping to ask — "same layout" is one of them. The old template wording used
   * neither: "template" is a word the tool has never heard, and "use the layout"
   * is not an exact-fidelity trigger, so Blot burned a turn confirming what the
   * owner had already said.
   *
   * ⚠️ AND IT NAMES THE SUBSTITUTION OUTRIGHT. A template's image is an invented
   * business and a competitor's is a real one; "my own product and branding"
   * keeps either brand out of the result, which is what the two separate asks
   * were reaching for.
   */
  it("asks in the replication tool's own words", () => {
    const ask = input.match(/`Replicate this ad[^`]*`/)?.[0] || "";
    expect(ask).toContain("same layout");
    expect(ask).toContain("my own product and branding");
    // The two invariants: the token is in the text and "@" is the last character.
    expect(ask).toContain("#${name}");
    expect(ask.trimEnd().endsWith("@`") || ask.endsWith("@`")).toBe(true);
  });

  /**
   * ⚠️ A WALL OF FINISHED ADS GIVES NO CLUE THE ADS ARE BUTTONS. The hover label
   * is the only thing that names the card's primary action.
   */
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

  /**
   * ⚠️ ONE PAYLOAD BUILDER FOR CLICK AND DRAG. media.js records why: two builders
   * drift, and the symptom is a click that attaches nothing while the drag works.
   */
  it("uses the same payload for the click and the drag", () => {
    expect(card).toContain("templateRefPayload(template)");
    expect(tab).toContain("templateRefPayload(template)");
  });

  /**
   * ⚠️ THE FLIGHT IS COSMETIC AND MUST STAY THAT WAY. Same contract as the Ad
   * Library's: it cannot report failure, so nothing about the outcome may depend
   * on it. It starts before the attach and returns nothing the copy reads.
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

  /**
   * ⚠️ THE RECT IS THE MEDIA'S, NOT THE CARD'S. Measuring the article would
   * include the shot caption, so the flyer would start taller than the creative
   * it is a picture of.
   */
  it("starts the flight from the creative", () => {
    expect(card).toContain("mediaRef.current?.getBoundingClientRect()");
    expect(card).toContain('<div className="relative" ref={mediaRef}>');
  });

  /**
   * ⚠️ THE INSTRUCTION MATCHES THE AD LIBRARY'S, DELIBERATELY. Two grids of
   * clickable ads that explain themselves differently read as two rules to learn,
   * and at 11px slate over full-colour creative the sentence is invisible — the
   * finding that suite already records.
   */
  it("draws the instruction the way the Ad Library does", () => {
    const row = tab.slice(tab.indexOf("Click a template to copy") - 400, tab.indexOf("Click a template to copy"));
    expect(row).toContain("text-ink");
    expect(row).toContain("font-medium");
    expect(row).toContain("CursorArrowRaysIcon");
  });

  /**
   * ⚠️ A SECOND COPY REPLACES THE FIRST, BECAUSE THE CLICK REWRITES THE WHOLE
   * PROMPT. setValue drops the previous `#token`, so without this the old
   * thumbnail stays in the row un-named and un-highlighted, and the next send
   * carries a reference the owner thinks they swapped out.
   *
   * ⚠️ AND IT REPLACES ONLY OTHER ADS. A library asset in the row belongs to the
   * owner; this feature does not get to bin it.
   */
  it("swaps the previous ad out on the next copy", () => {
    expect(input).toContain("{ insertMention: false, replace: true }");
    expect(drop).toContain("prev.filter((i) => !i.isReference)");
  });

  /**
   * ⚠️ THE DRAG STILL APPENDS. Dropping two ads is two deliberate references and
   * the drop inserts a token per ad rather than rewriting the prompt, so replace
   * must stay opt-in rather than becoming the function's behaviour.
   */
  it("keeps the drag additive", () => {
    expect(drop).toContain("replace = false");
  });

  /**
   * ⚠️ DELETING THE TOKEN TAKES THE THUMBNAIL WITH IT. `fromMention` was written
   * for this and, until now, was only ever CLEARED — nothing set it and nothing
   * read it, so an ad whose token the owner deleted stayed in the row and rode
   * along on the next send.
   */
  it("drops an ad from the row when its token is deleted", () => {
    expect(drop).toContain("fromMention: true");
    expect(input).toContain("prev.filter((i) => !i.fromMention || orderedIds.includes(i.id))");
  });

  /**
   * ⚠️ SCOPED BY THE FLAG, NOT BY isReference. The owner's own uploads are a
   * working set that only the row's X removes — a documented rule this must not
   * break.
   */
  it("leaves the owner's own images alone", () => {
    const prune = input.slice(input.indexOf("REVERSE SYNC"), input.indexOf("}, [value, draftImages, products]"));
    // The PREDICATE, not the prose around it — the comment above it names
    // isReference precisely to say why the code must not test for it.
    const predicate = prune.split("\n").find((l) => l.includes("prev.filter(")) || "";
    expect(predicate).toContain("!i.fromMention");
    expect(predicate).not.toContain("isReference");
  });

  /**
   * ⚠️ SUBMIT CLEARS THE FLAG IN THE SAME BATCH AS setValue(""). Sending empties
   * the text, so an unbatched clear would read "every token is gone" and bin the
   * very reference the message was about.
   */
  it("does not bin the reference on send", () => {
    expect(input).toContain('setValue("")');
    expect(input).toContain("prev.map((i) => (i.fromMention ? { ...i, fromMention: false } : i))");
  });

  /**
   * ⚠️ THE GRID MEASURES ITSELF, NOT THE WINDOW. This shipped as
   * `columns-2 lg:columns-3`, and `lg:` is a VIEWPORT breakpoint — it says
   * nothing about a panel the owner drags between a 360px floor and 80% of the
   * shell. At the default width (two thirds) that left templates on three
   * columns while the Ad Library beside it showed four.
   *
   * ⚠️ AND THE LADDER IS PINNED TO AdLibraryTab's, not copied and left to drift.
   * Two walls of clickable ads in one panel that reflow at different widths read
   * as a bug in whichever the eye lands on second. If the Ad Library retunes,
   * this fails and both move together.
   */
  it("reflows on its own width, on the Ad Library's steps", () => {
    const ladder = /columns-1 @min-\[360px\]:columns-2 @min-\[520px\]:columns-3 @min-\[860px\]:columns-4/;
    const adLibrary = src("src/components/features/platform/panels/ResearchPanel/AdLibraryTab.jsx");
    expect(tab).toMatch(ladder);
    expect(adLibrary).toMatch(ladder);
    // A container query with no container silently never matches, leaving one column.
    expect(tab).toContain("@container");
    // The CLASS line, not the file — the comment above it quotes the viewport
    // ladder it replaced, and asserting over prose fails on the explanation.
    const grid = tab.split("\n").find((l) => l.includes("columns-1 @min-")) || "";
    expect(grid).not.toContain("lg:columns");
  });
});
