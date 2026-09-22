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
   * ⚠️ LABELLED ROWS, NOT A RUN-ON LINE (owner call 2026-09-21). The headline, description
   * and picture used to share one wrapping line separated by middots, which read as a
   * sentence rather than as fields and gave the eye nowhere to land. The owner is scanning
   * for the one thing they want to change.
   *
   * ⚠️ AND TWO HALVES, NOT FIVE PEERS (owner call 2026-09-22). With the picture's words on
   * a row of their own the rows were five deep and one of them exploded: a live set listed
   * "Strategy:", "Creative:", "Management:", "Blot", "Everything:", "Active" one per line,
   * six table cells that mean nothing apart. An ad is what is drawn and what is written, so
   * the drawn half is one block led by the hook and the written half is three plain rows.
   */
  it("gives every part of an ad its own labelled row", () => {
    const out = html("ads", JSON.stringify({
      title: "The 1 ad we'll test",
      angles: [{ name: "Comfort", why: "They stand all day.", ads: [
        { label: "Ad 1", hook: "H1", primary_text: "P1", headline: "HL1", description: "D1", picture: { text: "a new image", words_in_picture: ["On it", "From $29"], image_prompt: null } },
      ] }],
    }));
    // ⚠️ NO "Hook" ROW: the hook is the line drawn on the picture now, so it leads the
    // image block and a row of its own would show the owner the same line twice.
    for (const name of ["Primary", "Headline", "Description"]) {
      expect(out, name).toContain(`>${name}</dt>`);
    }
    expect(out).not.toContain(">Hook</dt>");
    // The drawn half is its own block, led by the hook at the size its job deserves.
    expect(out).toContain("On the image");
    expect(out).toMatch(/text-\[14px\] font-semibold[^>]*>\u201cOn it\u201d/);
    /**
     * ⚠️ EVERY LINE THE FRAME WILL SET IS STILL ON SCREEN. Each one is a claim the owner is
     * approving — what a comparison table says about a competitor is something the business
     * has to stand behind — so moving them out of the row list must not mean hiding them.
     * One wrapped line, not one line each.
     */
    expect(out).toContain("From $29");
    expect(out).toContain("Also in frame");
    // The angle carries the argument and the reason it lands; the ad carries the words.
    expect(out).toContain("Angle 1");
    expect(out).toContain("They stand all day.");
  });

  /**
   * ⚠️ THE PROMPT IS THE CONTRACT, NOT THE EXPLANATION (owner call 2026-09-21). Several
   * hundred words of hex codes and layout terms per ad, printed in full, buried the copy
   * the owner is really judging — and its opening sentence, shown alone, still led with
   * "#1A1A1A". What they approve from is a sentence they can picture; what they must be
   * ABLE to read is the exact instruction, so it is a closed bar rather than gone.
   */
  it("explains the picture in plain words and folds the prompt away", () => {
    const prompt = "A deep charcoal (#1A1A1A) square field, even catalogue light, no shadows, type set flush left.";
    const out = html("ads", JSON.stringify({
      title: "The 1 ad we'll test",
      angles: [{ name: "Comfort", ads: [
        { label: "Ad 1", hook: "H1", primary_text: "P1", headline: "HL1", picture: { text: "a new image", summary: "One big number low on a dark field.", image_prompt: prompt } },
      ] }],
    }));
    expect(out).toContain("One big number low on a dark field.");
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
