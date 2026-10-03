import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import EditPausedBanner from "../EditPausedBanner";

describe("EditPausedBanner", () => {
  it("says editing waits for the ads, and that looking does not", () => {
    const html = renderToStaticMarkup(h(EditPausedBanner));
    expect(html).toContain('role="status"');
    expect(html).toContain("Editing is paused until your ads are ready.");
    expect(html).toContain("You can still look around.");
  });
});
