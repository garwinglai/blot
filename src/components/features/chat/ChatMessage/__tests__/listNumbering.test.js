import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { buildMarkdownComponents } from "../ChatMessage";

/**
 * ⚠️ A LIST KEEPS ITS OWN NUMBERS (dogfood 2026-11-01). The list component dropped `start`, so
 * "give me more" ideas Blot numbered 6 to 10 showed on screen as 1 to 5, and "I like 1 and 4"
 * picked from the first list, which is what 1 and 4 meant in Blot's own text.
 */
describe("a numbered list in chat", () => {
  it("starts where Blot's text starts it", () => {
    const html = renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], components: buildMarkdownComponents() }, "6. **One**\n7. **Two**"));
    expect(html).toContain('start="6"');
  });
});
