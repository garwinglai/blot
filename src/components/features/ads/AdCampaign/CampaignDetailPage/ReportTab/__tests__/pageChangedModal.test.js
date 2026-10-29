/**
 * The question before Reanalyze: plain, dated, two answers. Renders with `react-dom/server`.
 */
import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The real Modal renders through a portal, which a server render leaves empty.
vi.mock("@/components/ui", () => ({
  Modal: ({ isOpen, title, children }) => (isOpen ? h("div", null, h("h2", null, title), children) : null),
}));
const { default: PageChangedModal } = await import("../PageChangedModal");

const prose = (html) => html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("PageChangedModal", () => {
  it("asks whether the site changed since the dated read, with a yes and a no", () => {
    const text = prose(renderToStaticMarkup(h(PageChangedModal, { since: "2026-10-21T12:00:00Z", onAnswer: () => {}, onClose: () => {} })));
    expect(text).toContain("Changed your website?");
    expect(text).toContain("Blot last read your landing page on Oct 21");
    expect(text).toContain("Yes, read it again");
    expect(text).toContain("No, it's the same");
  });

  it("is closed with no date", () => {
    expect(prose(renderToStaticMarkup(h(PageChangedModal, { since: null, onAnswer: () => {}, onClose: () => {} })))).not.toContain("Changed your website");
  });
});
