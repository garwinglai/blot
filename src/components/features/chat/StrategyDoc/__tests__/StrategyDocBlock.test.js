import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import StrategyDocBlock from "../StrategyDocBlock";
import { docBlockKind } from "../docBlock";
import { fence } from "@/lib/ads/campaignFlow/prompt/docFormat";

/** No jsdom here: rendered with react-dom/server, asserted on the markup. */
const html = (kind, raw) => renderToStaticMarkup(createElement(StrategyDocBlock, { kind, raw }));

/** The chat's own wiring for fenced blocks, as in ChatMessage's markdown components. */
const components = {
  pre: ({ children, node }) => (docBlockKind(node?.children?.[0]?.properties?.className) ? children : createElement("pre", null, children)),
  code: ({ className, children }) => (docBlockKind(className) ? createElement(StrategyDocBlock, { kind: docBlockKind(className), raw: String(children) }) : createElement("code", null, children)),
};

describe("StrategyDocBlock", () => {
  /**
   * The block survives the round trip the chat actually puts it through: the server fences
   * it, react-markdown parses it as a code block, and ChatMessage's `pre`/`code` components
   * hand it back as a component rather than printing the JSON.
   *
   * ⚠️ THIS USED TO RENDER THE WHOLE STRATEGY DOCUMENT, WHICH NO LONGER EXISTS. Its nine
   * sections stopped rendering in f29fa864 and were deleted; `ads` is the one kind a live
   * document still emits (renderAdsDocument), so that is what the wiring is proven on.
   */
  it("draws a fenced block the server wrote, without ever showing the fence", () => {
    const text = `Here are the ads.\n\n${fence("ads", {
      title: "The 1 ad we'll test",
      angles: [{ name: "Comfort", ads: [{ label: "Ad 1", hook: "H1", primary_text: "P1", headline: "HL1" }] }],
    })}`;
    const out = renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], components }, text));
    expect(out).toContain("The 1 ad we&#x27;ll test");
    expect(out).toContain("HL1");
    // The JSON and its fence never reach the owner.
    expect(out).not.toContain("blot-");
    expect(out).not.toContain("<pre");
    // A brief: no cards, no tables, no headings.
    expect(out).not.toContain("<table");
    expect(out).not.toContain("<h2");
  });

  /** A 36px thumbnail of an ad the owner shared is unreadable, so it has to open. */
  it("gives an ad's own picture a control that enlarges it", () => {
    const out = html("ads", JSON.stringify({
      title: "The 2 ads we'll run",
      angles: [{ name: "Comfort", ads: [
        { label: "Ad 1", hook: "H1", primary_text: "P1", headline: "HL1", picture: { text: "your finished ad, run as it is", image_url: "https://x/a1.png" } },
        { label: "Ad 2", hook: "H2", primary_text: "P2", headline: "HL2", picture: { text: "a new image, made once you approve its prompt", image_url: null } },
      ] }],
    }));
    expect(out).toContain('aria-label="Enlarge the image for Ad 1"');
    expect(out).toContain("cursor-zoom-in");
    // The shape is the ad's own: a set height with the width left to the image, and the
    // height is what animates open, so the frame hugs the picture the whole way.
    expect(out).toContain("h-auto w-auto max-w-full");
    expect(out).toContain("max-height:96px");
    expect(out).not.toContain("object-cover");
    expect(out).toContain("https://x/a1.png");
    // Ad 2 has no picture of its own yet, so there is nothing to open.
    expect(out.match(/aria-label="Enlarge/g)).toHaveLength(1);
  });

  /**
   * ⚠️ FOUR NAMED LINES IN A NUMBERED LIST, AND NOTHING ELSE (owner call 2026-09-23).
   * Three shapes were tried here in two days — a middot run-on, labelled rows inside a
   * left rule, then a filled picture panel stacked on those — and every one came back
   * "bloated". The ads were never the problem; the chrome was. An `ol` numbers them for
   * free, and the four fields are the whole ad.
   */
  it("gives every part of an ad its own labelled row", () => {
    const out = html("ads", JSON.stringify({
      title: "The 1 ad we'll test",
      angles: [{ name: "Comfort", why: "They stand all day.", ads: [
        { label: "Ad 1", hook: "H1", primary_text: "P1", headline: "HL1", description: "D1", picture: { text: "a new image", words_in_picture: ["On it", "From $29"], image_prompt: null } },
      ] }],
    }));
    for (const name of ["Hook", "Caption", "Headline", "Description"]) {
      expect(out, name).toContain(`>${name}</dt>`);
    }
    /**
     * ⚠️ THE HOOK ROW IS THE LINE THE FRAME WILL SET, not the `hook` field. Here they
     * disagree on purpose — the record says "H1" and the frame draws "On it" — and the
     * owner must read what actually gets printed.
     */
    expect(out).toContain(">On it</dd>");
    expect(out).not.toContain(">H1</dd>");
    /**
     * ⚠️ THE SCENE AND THE FRAME'S OTHER WORDS ARE GONE FROM THE ROWS. A live set spent
     * six lines on "Strategy:", "Creative:", "Management:", "Blot", "Everything:",
     * "Active" — mock dashboard labels that mean nothing away from the picture. The
     * prompt still holds every word of them.
     */
    expect(out).not.toContain("From $29");
    expect(out).not.toContain("Also in frame");
    expect(out).not.toContain("a new image");
    // Numbered once across the whole set, because "change ad 3" means the third ad.
    expect(out).toContain("<ol start=\"1\"");
    // The angle carries the argument and the reason it lands; the ad carries the words.
    expect(out).toContain("Angle 1");
    expect(out).toContain("They stand all day.");
  });

  /** The numbering runs through the set, so the second angle's first ad is not "1" again. */
  it("numbers the ads once across every angle", () => {
    const out = html("ads", JSON.stringify({
      title: "The 3 ads we'll test",
      angles: [
        { name: "Cost", ads: [{ label: "Ad 1", headline: "A" }, { label: "Ad 2", headline: "B" }] },
        { name: "Speed", ads: [{ label: "Ad 3", headline: "C" }] },
      ],
    }));
    expect(out).toContain("<ol start=\"1\"");
    expect(out).toContain("<ol start=\"3\"");
  });

  /**
   * ⚠️ THE PROMPT IS THE CONTRACT (owner call 2026-09-21), and since 2026-09-23 it is the
   * only way to the picture's detail: the plain-language scene line came out with the rest
   * of the frame words. Several hundred words of hex codes per ad buried the copy when
   * they were printed, so it stays a closed bar — reachable, never in the way.
   */
  it("folds the prompt away and shows no scene line", () => {
    const prompt = "A deep charcoal (#1A1A1A) square field, even catalogue light, no shadows, type set flush left.";
    const out = html("ads", JSON.stringify({
      title: "The 1 ad we'll test",
      angles: [{ name: "Comfort", ads: [
        { label: "Ad 1", hook: "H1", primary_text: "P1", headline: "HL1", picture: { text: "a new image", summary: "One big number low on a dark field.", image_prompt: prompt } },
      ] }],
    }));
    expect(out).not.toContain("One big number low on a dark field.");
    // Closed: the instruction is reachable, not in the owner's way.
    expect(out).toContain("Read the image prompt");
    expect(out).not.toContain("#1A1A1A");
  });

  it("shows nothing for a block still arriving or of a kind it doesn't know", () => {
    expect(html("runs", '{"items":[{"label":"Da')).toBe("");
    expect(html("run", '{"items":[]}')).toBe("");
  });

  it("reads the kind only off a blot code block", () => {
    expect(docBlockKind(["language-blot-bars"])).toBe("bars");
    expect(docBlockKind("language-js")).toBeNull();
    expect(docBlockKind(undefined)).toBeNull();
  });
});
