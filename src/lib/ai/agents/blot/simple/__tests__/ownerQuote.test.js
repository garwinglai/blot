import { describe, it, expect } from "vitest";
import {
  withCurrentUserMessage, ownerJustAffirmed, ownerReallySaid, ownerWords, lastUserText, ownerSaidGo, theirOwnWords,
} from "../ownerQuote";

/**
 * /api/chat/stream fetches chat_messages before it inserts the user's new row, so the
 * history a tool receives stops at Blot's previous reply. Every position check here needs
 * the owner's message last.
 */
describe("withCurrentUserMessage", () => {
  const priorTurn = [
    { role: "user", content: "you build it" },
    { role: "assistant", content: "Leads makes more sense here. Go with Leads?" },
  ];

  it("puts what they just typed where the gates look for it", () => {
    const t = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(t.at(-1)).toEqual({ role: "user", content: "leads sounds right" });
  });

  it("is what turns a yes from false into true", () => {
    expect(ownerJustAffirmed(priorTurn)).toBe(false);
    expect(ownerJustAffirmed(withCurrentUserMessage(priorTurn, "yes"))).toBe(true);
  });

  it("lets a quote from this turn be checked at all", () => {
    expect(ownerReallySaid(ownerWords(priorTurn), "leads sounds right")).toBe(false);
    const t = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(ownerReallySaid(ownerWords(t), "leads sounds right")).toBe(true);
  });

  it("never appends the same message twice", () => {
    const once = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(withCurrentUserMessage(once, "leads sounds right")).toHaveLength(once.length);
    expect(withCurrentUserMessage(once, "Leads sounds right!")).toHaveLength(once.length);
  });

  it("leaves the history alone when there is nothing to add", () => {
    expect(withCurrentUserMessage(priorTurn, "")).toBe(priorTurn);
    expect(withCurrentUserMessage(priorTurn, null)).toBe(priorTurn);
    expect(withCurrentUserMessage(null, "hi")).toEqual([{ role: "user", content: "hi" }]);
  });
});

describe("lastUserText", () => {
  it("hands back their words verbatim, not a normalized form", () => {
    expect(lastUserText([
      { role: "user", content: "yes" },
      { role: "assistant", content: "ok?" },
      { role: "user", content: "  Leads sounds right!  " },
    ])).toBe("Leads sounds right!");
  });

  it("is null when the owner has not spoken", () => {
    expect(lastUserText([{ role: "assistant", content: "hi" }])).toBeNull();
    expect(lastUserText([])).toBeNull();
  });
});

describe("ownerSaidGo", () => {
  const after = (blot, owner) => [{ role: "assistant", content: blot }, { role: "user", content: owner }];
  const plan = "Here is the plan. [Go](/action/go)";

  it("takes a plain yes to the plan or the Go button", () => {
    for (const yes of ["Go", "yes", "looks good", "ship it", "lets do it!"]) {
      expect(ownerSaidGo(after(plan, yes)), yes).toBe(true);
    }
    expect(ownerSaidGo(after("Want me to build this?", "yep"))).toBe(true);
  });

  it("does not take a yes that changes something", () => {
    for (const change of ["yes but make it $400 a day", "ok drop ad 3", "looks good, actually wait", "yes if the offer is 10%"]) {
      expect(ownerSaidGo(after(plan, change)), change).toBe(false);
    }
  });

  it("needs Blot to have put something to them", () => {
    expect(ownerSaidGo(after("Research is done.", "ok"))).toBe(false);
    expect(ownerSaidGo([{ role: "user", content: "go" }])).toBe(false);
  });

  it("takes the go button's own label word for word, only where the button was offered", () => {
    const label = "Approve and draft the ad images";
    expect(ownerSaidGo(after(`Here is the plan. [${label}](/action/go)`, label), { buttonLabel: label })).toBe(true);
    expect(ownerSaidGo(after("Want me to start?", label), { buttonLabel: label })).toBe(false);
  });

  it("takes a tap on a button whose wording has since changed", () => {
    const old = "Approve and draft the ad images";
    expect(ownerSaidGo(after(`Here is the plan. [${old}](/action/go)`, old), { buttonLabel: "Approve and write image prompts" })).toBe(true);
  });

  it("does not take a long message that happens to open with yes", () => {
    expect(ownerSaidGo(after(plan, "yes the buyer section is really spot on for us"))).toBe(false);
  });
});

describe("theirOwnWords: the owner's description, not the model's retelling of it", () => {
  const said = "create an ad where a kid in a costume grabs an unreal from a basket on a porch for halloween";
  const history = [
    { role: "user", content: "Generate an ad for my product @Dark Chocolate Peanut Butter Cups" },
    { role: "assistant", content: "Here are three different directions to pick from." },
    { role: "user", content: said },
  ];

  it("swaps a retelling for what they typed", () => {
    const retold = "a kid in a Halloween costume reaching into a candy basket on a front porch, grabbing an UNREAL chocolate peanut butter cup";
    expect(theirOwnWords(history, retold)).toBe(said);
  });

  it("keeps a quote they really typed, even a part of their message", () => {
    expect(theirOwnWords(history, "a kid in a costume grabs an unreal from a basket")).toBe("a kid in a costume grabs an unreal from a basket");
  });

  it("never lets a short reply stand in for a description", () => {
    const later = [...history.slice(0, 2), { role: "user", content: "generate one" }];
    expect(theirOwnWords(later, "a red bike on a beach at dawn")).toBe("a red bike on a beach at dawn");
  });
});
