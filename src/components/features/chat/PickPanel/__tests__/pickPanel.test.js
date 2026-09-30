import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { latestPick, parsePick, pickReply, orderedIds, buildPickReply } from "../latestPick";
import { readPickReply } from "@/lib/ads/campaignFlow/angles/menuPicks";
import Matchup from "../../StrategyDoc/Matchup";
import PickPanel from "../PickPanel";
import PickComposer from "../PickComposer";
import PickList from "../../StrategyDoc/PickList";
import PickRow from "../PickRow";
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
    expect(html).toContain("2 of 2 ads");
    expect(html).not.toContain("your budget reads");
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

  it("always offers a way back to typing: Esc, bottom left", () => {
    expect(html).toContain("Esc");
    expect(html).toContain("to cancel");
    expect(html).not.toContain("Type something else");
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

/**
 * ⚠️ OWNER CALL 2026-09-29: THE FLAT PICKER. Concepts only, "Generate N ads" builds at once,
 * a sentence asks about pictures first, "Generate more" adds five, and the owner can type
 * their own ideas in. Every reply it sends is one the server reads without a model.
 */
describe("the flat picker", () => {
  const flat = { id: "m9", role: "assistant", content: `Pick.\n\n${pickBlock({ concepts, picked: [concepts[0], concepts[2]], max: 2, flat: true })}` };
  const pick = latestPick([flat]);
  const html = renderToStaticMarkup(createElement(PickPanel, { pick, onSend: () => {}, onTypeInstead: () => {} }));

  it("shows one list with no angle headings, and both ways on", () => {
    expect(html).not.toContain("Money out");
    expect(html).toContain("Select angles to test");
    expect(html).toContain("Generate ads");
    expect(html).toContain("Discuss images in detail");
    expect(html).toContain("Generate more");
    expect(html).toContain("Add your own idea");
    expect(html).toContain("to cancel");
  });

  /**
   * ⚠️ OWNER CALL 2026-09-29: "Generate more" top right, the two ways on side by side bottom
   * right, images first, then Generate.
   */
  it("puts Generate more above the list and the images button left of Generate", () => {
    expect(html.indexOf("Generate more")).toBeLessThan(html.indexOf("Add your own idea"));
    expect(html.indexOf("to cancel")).toBeLessThan(html.indexOf("Discuss images in detail"));
    expect(html.indexOf("Discuss images in detail")).toBeLessThan(html.indexOf("Generate ads"));
  });

  it("sends replies the server reads as the picks, their ideas and the pictures choice", () => {
    const generate = buildPickReply({ verb: pick.verb, ids: ["1a", "2a"] });
    expect(readPickReply(generate, concepts)).toEqual({ ids: ["1a", "2a"], ideas: [], pictures: false });
    const pictures = buildPickReply({ verb: pick.pictures.verb, ids: ["1a"], ideas: ["founder on camera"], picturesLine: pick.pictures.line });
    expect(readPickReply(pictures, concepts)).toEqual({ ids: ["1a"], ideas: ["founder on camera"], pictures: true });
    const onlyIdeas = buildPickReply({ verb: pick.verb, ideas: ["a", "b"] });
    expect(readPickReply(onlyIdeas, concepts)).toEqual({ ids: [], ideas: ["a", "b"], pictures: false });
  });

  // Owner call 2026-09-29: Generate more loads in place, and nothing else can be pressed meanwhile.
  it("loads more in place, with every other way on disabled", () => {
    const loading = renderToStaticMarkup(createElement(PickPanel, { pick, onSend: () => {}, onTypeInstead: () => {}, loadingMore: true }));
    expect(loading).toContain("Generating...");
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("Select angles to test");
    const buttons = loading.match(/<button[^>]*>/g).filter((b) => !b.includes("aria-expanded") && !b.includes("role=\"checkbox\""));
    expect(buttons.every((b) => b.includes("disabled"))).toBe(true);
  });

  it("starts from the owner's own checks and ideas when the menu has grown", () => {
    const initial = { chosen: ["1b"], ideas: [{ key: "k", text: "my idea", checked: true }] };
    const grown = renderToStaticMarkup(createElement(PickPanel, { pick, onSend: () => {}, onTypeInstead: () => {}, initial }));
    expect(grown.match(/aria-checked="true"/g)).toHaveLength(2);
    expect(grown).toContain("my idea");
    expect(grown).toContain("Generate ads");
  });
});

describe("the pictures the chat shows back", () => {
  it("draws the matchup, with words where Blot makes the picture", () => {
    const html = renderToStaticMarkup(createElement(Matchup, { items: [
      { id: "1a", hook: "You paid for clicks.", use: "Your image, used as it is", thumb: "https://x/a.png", name: "spring" },
      { id: "2a", hook: "Your retainer ate it.", use: "Blot makes it", thumb: null },
    ] }));
    expect(html).toContain("Your image, used as it is");
    expect(html).toContain("Blot makes it");
    expect(html.match(/<img/g)).toHaveLength(1);
  });

  // Owner call 2026-09-30: three times the old size, in the picture's own shape, tap to enlarge.
  it("shows the picture uncropped, as a button that enlarges it", () => {
    const html = renderToStaticMarkup(createElement(Matchup, { items: [{ id: "1", hook: "h", use: "Run as it is", thumb: "https://x/a.png", name: "spring" }] }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Enlarge spring"');
    expect(html).toContain("w-36");
    expect(html).not.toContain("object-cover");
  });
});

describe("a v2 row", () => {
  it("shows the ad's copy between its line and its picture", () => {
    const html = renderToStaticMarkup(createElement(PickRow, { id: "1", text: "Why is my CPA up?", copy: "A straight answer · Ask Blot.", detail: "a chat demo: A chat.", checked: false, onToggle: () => {} }));
    expect(html.indexOf("Why is my CPA up?")).toBeLessThan(html.indexOf("A straight answer"));
    expect(html.indexOf("A straight answer")).toBeLessThan(html.indexOf("a chat demo"));
  });
});
