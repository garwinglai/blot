import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { latestPick, parsePick, pickReply, orderedIds } from "../latestPick";
import PickPanel from "../PickPanel";
import PickComposer from "../PickComposer";
import PickList from "../../StrategyDoc/PickList";
import { pickBlock } from "@/lib/ads/campaignFlow/prompt/pickBlock";
import { idsOnlyReply } from "@/lib/ads/campaignFlow/concepts/conceptsRecord";

const concepts = [
  { id: "1a", angle: "Money out", hook: "You paid for clicks.", angle_index: 0 },
  { id: "1b", angle: "Money out", hook: "Where did it go?", angle_index: 0 },
  { id: "2a", angle: "Agency bill", hook: "Your retainer ate it.", angle_index: 1 },
];
// The block exactly as the server writes it, so the two halves cannot drift.
const content = `Here's the buyer.\n\n${pickBlock({ concepts, picked: [concepts[0], concepts[2]], max: 2 })}`;
const blot = { id: "m2", role: "assistant", content };

describe("reading the picker off the thread", () => {
  it("reads the block the server writes", () => {
    const pick = parsePick(content);
    expect(pick.groups.map((g) => g.label)).toEqual(["Money out", "Agency bill"]);
    expect(pick.picked).toEqual(["1a", "2a"]);
    expect(pick.max).toBe(2);
  });

  it("is live only while Blot's message is the last one", () => {
    expect(latestPick([{ id: "m1", role: "user", content: "hi" }, blot])?.messageId).toBe("m2");
    expect(latestPick([blot, { id: "m3", role: "user", content: "Run 1a" }])).toBe(null);
    expect(latestPick([{ id: "m4", role: "assistant", content: "no picker" }])).toBe(null);
  });

  it("waits for a whole block rather than reading half of one", () => {
    expect(parsePick('```blot-pick\n{"groups":[{"label":"x","items":[{"id":"1a"')).toBe(null);
  });

  // The server records this without a model, in the order the list shows.
  it("sends a reply the server matches as a pick", () => {
    const reply = pickReply("Run", orderedIds(parsePick(content).groups).filter((id) => id !== "1b"));
    expect(reply).toBe("Run 1a and 2a");
    expect(idsOnlyReply(reply, concepts)).toEqual(["1a", "2a"]);
  });
});

describe("the picker", () => {
  const pick = latestPick([blot]);
  const html = renderToStaticMarkup(createElement(PickPanel, { pick, onSend: () => {}, onTypeInstead: () => {} }));

  it("arrives with Blot's picks checked and the count the budget reads", () => {
    expect(html.match(/aria-checked="true"/g)).toHaveLength(2);
    expect(html.match(/aria-checked="false"/g)).toHaveLength(1);
    expect(html).toContain("2 of 2 ads your budget reads");
    expect(html).toContain("Run 2 ads");
  });

  // A long menu takes half the screen, so the owner can fold it to reread the chat.
  it("folds from its title, open by default, and keeps Run while folded", () => {
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html).toContain("Pick the ads to run");
  });

  /**
   * ⚠️ IT FOLLOWS THE THEME. The first repaint put it on the composer's `coal`, which never
   * flips, so it stayed dark in light mode. It is a `card` now, and nothing fixed-colour
   * (cream, coal, grape) may sit on it or it breaks one of the two themes.
   */
  it("uses only colours that flip with the theme", () => {
    expect(html).toContain("bg-card");
    expect(html).not.toMatch(/\b(text|bg|border|ring)-(cream|coal|grape)\b/);
  });

  it("always offers a way back to typing", () => {
    expect(html).toContain("Type something else");
  });

  it("gives the composer back while a turn runs", () => {
    const composer = createElement("textarea", { "data-composer": true });
    const busy = renderToStaticMarkup(createElement(PickComposer, { messages: [blot], busy: true, onSend: () => {} }, composer));
    expect(busy).toContain("data-composer");
    const live = renderToStaticMarkup(createElement(PickComposer, { messages: [blot], onSend: () => {} }, composer));
    expect(live).not.toContain("data-composer");
  });
});

describe("the list in the thread", () => {
  const { groups } = parsePick(content);

  it("shows nothing while the picker is live, so it is never read twice", () => {
    expect(renderToStaticMarkup(createElement(PickList, { groups, stale: false }))).toBe("");
  });

  it("stays readable once the thread has moved on", () => {
    const html = renderToStaticMarkup(createElement(PickList, { groups, stale: true }));
    expect(html).toContain("Money out");
    expect(html).toContain("Your retainer ate it.");
  });
});
