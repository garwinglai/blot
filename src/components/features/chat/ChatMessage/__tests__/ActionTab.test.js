import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ActionTab, { linkText } from "../ActionTab";

// No jsdom in this project: render to markup and assert on it.
describe("ActionTab", () => {
  it("reads the label however the markdown renderer nested it", () => {
    expect(linkText("Approve and draft the ad images")).toBe("Approve and draft the ad images");
    expect(linkText(["Approve and ", createElement("strong", null, "build")])).toBe("Approve and build");
  });

  it("is a full-width row that names the next step", () => {
    const html = renderToStaticMarkup(createElement(ActionTab, { label: "Approve and build the campaign", onSendMessage: () => {} }));
    expect(html).toContain("w-full");
    expect(html).toContain("Approve and build the campaign");
    expect(html).not.toMatch(/disabled=""/);
  });

  it("can send words other than its label", () => {
    const sent = [];
    const tab = ActionTab({ label: "Continue without these", reply: "Continue without these gaps", onSendMessage: (t) => sent.push(t) });
    tab.props.onClick();
    expect(sent).toEqual(["Continue without these gaps"]);
  });

  it("can open something instead of sending a reply, looking the same", () => {
    let opened = 0;
    const tab = ActionTab({ label: "You build the campaign, ask Blot for help", onClick: () => { opened += 1; } });
    tab.props.onClick();
    expect(opened).toBe(1);
    expect(renderToStaticMarkup(tab)).toContain("w-full");
  });

  it("can't be tapped once the conversation moved past it", () => {
    const html = renderToStaticMarkup(createElement(ActionTab, { label: "Continue without these", onSendMessage: () => {}, stale: true }));
    expect(html).toMatch(/disabled=""/);
  });
});
