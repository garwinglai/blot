import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import StrategyDocBlock from "../StrategyDocBlock";
import { docBlockKind } from "../docBlock";
import { strategyDocBlocks, strategyDocContext } from "@/lib/ads/campaignFlow/prompt/strategyDoc";
import { conversation } from "@/lib/ads/campaignFlow/prompt/strategyDoc/__tests__/fixture";

/** No jsdom here: rendered with react-dom/server, asserted on the markup. */
const html = (kind, raw) => renderToStaticMarkup(createElement(StrategyDocBlock, { kind, raw }));

/** The chat's own wiring for fenced blocks, as in ChatMessage's markdown components. */
const components = {
  pre: ({ children, node }) => (docBlockKind(node?.children?.[0]?.properties?.className) ? children : createElement("pre", null, children)),
  code: ({ className, children }) => (docBlockKind(className) ? createElement(StrategyDocBlock, { kind: docBlockKind(className), raw: String(children) }) : createElement("code", null, children)),
};

describe("StrategyDocBlock", () => {
  it("draws every section of a real strategy document from the markdown the server writes", () => {
    const text = strategyDocBlocks(() => strategyDocContext(conversation(), { productId: "p1" })).map((b) => b.render()).join("\n\n");
    const out = renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], components }, text));
    for (const seen of ["$61.70 a lead", "Benchmark reports", "What we are testing", "Hook 3", "Headline: Headline 3", "run it once it", "What happens next"]) {
      expect(out, seen).toContain(seen);
    }
    expect(out).not.toContain("blot-");
    expect(out).not.toContain("<pre");
    // A brief: no cards, no tables, no headings.
    expect(out).not.toContain("<table");
    expect(out).not.toContain("<h2");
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
