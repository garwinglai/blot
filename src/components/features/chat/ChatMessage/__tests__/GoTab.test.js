import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import GoTab, { linkText } from "../GoTab";

// No jsdom in this project: render to markup and assert on it.
describe("GoTab", () => {
  it("reads the label however the markdown renderer nested it", () => {
    expect(linkText("Approve and draft the ad images")).toBe("Approve and draft the ad images");
    expect(linkText(["Approve and ", createElement("strong", null, "build")])).toBe("Approve and build");
  });

  it("is a full-width row that names the next step", () => {
    const html = renderToStaticMarkup(createElement(GoTab, { label: "Approve and build the campaign", onSendMessage: () => {} }));
    expect(html).toContain("w-full");
    expect(html).toContain("Approve and build the campaign");
    expect(html).not.toMatch(/disabled=""/);
  });

  it("can't be tapped once the conversation moved past it", () => {
    const html = renderToStaticMarkup(createElement(GoTab, { label: "Approve and build the campaign", onSendMessage: () => {}, stale: true }));
    expect(html).toMatch(/disabled=""/);
  });
});
