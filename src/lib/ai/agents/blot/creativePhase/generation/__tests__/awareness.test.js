import { describe, it, expect } from "vitest";
import {
  AWARENESS_STAGES, AWARENESS_GUIDANCE, AWARENESS_CHROME,
  OVERLAY_TREATMENTS, OVERLAY_PLACEMENTS,
  frameworkForAngle, frameworkForAwareness,
} from "../frameworks";
import { buildArtDirectorPrompt, REGISTER_NAMES, registerForAdIndex } from "../buildArtDirectorPrompt";
import { toBoxAngle } from "../seedCohort";

describe("awareness stages", () => {
  it("covers all five Schwartz stages, in order", () => {
    expect(AWARENESS_STAGES).toEqual([
      "unaware", "problem_aware", "solution_aware", "product_aware", "most_aware",
    ]);
  });

  it("has guidance and a chrome level for every stage", () => {
    for (const s of AWARENESS_STAGES) {
      expect(AWARENESS_GUIDANCE[s]).toBeTruthy();
      expect(AWARENESS_CHROME[s]).toBeTruthy();
    }
  });

  // Each stage must want a DIFFERENT treatment, or every ad ends up with the
  // same banner and the same row of pills.
  it("gives every stage its own treatment guidance", () => {
    expect(new Set(Object.values(AWARENESS_CHROME)).size).toBe(AWARENESS_STAGES.length);
    expect(AWARENESS_CHROME.unaware).toMatch(/not look like a brand ad/i);
    expect(AWARENESS_CHROME.most_aware).toMatch(/offer, price or deadline set large/i);
  });

  /**
   * ⚠️ NO STAGE MAY ASK FOR A DRAWN BUTTON — a compliance floor, not a preference.
   *
   * Meta's Nonexistent Functionality policy prohibits an ad image depicting an
   * interactive element that does not work, and a rounded pill reading "Start Free"
   * in a static picture is one. Two stages used to ask for exactly that, and the
   * brief then told the model to draw it as a solid rounded pill. Meta renders the
   * ad's real call-to-action beneath the picture from `call_to_action_type`, so
   * there was never anything to gain by drawing a second, dead copy of it.
   */
  it("never asks any stage for a button in the picture", () => {
    for (const s of AWARENESS_STAGES) {
      expect(AWARENESS_CHROME[s]).not.toMatch(/\bbuttons?\b/i);
      expect(AWARENESS_CHROME[s]).not.toMatch(/call-to-action button/i);
    }
  });

  it("gives the two buying-ready stages the reassurance line instead", () => {
    // The space a button filled is real — a claim with nothing under it reads
    // unfinished — so it is filled with the fact that removes the last objection.
    expect(AWARENESS_CHROME.product_aware).toMatch(/reassurance/i);
    expect(AWARENESS_CHROME.most_aware).toMatch(/reassurance/i);
  });

  // Regression: "cold reader" used to bottom out at "no text at all", which
  // produced wordless images. Native means it looks person-made, not silent.
  it("never tells a stage to go wordless", () => {
    for (const s of AWARENESS_STAGES) {
      expect(AWARENESS_CHROME[s]).not.toMatch(/^none\b/i);
    }
    expect(AWARENESS_CHROME.unaware).toMatch(/still needs words/i);
  });

  it("offers placements beyond a full-width bar", () => {
    expect(OVERLAY_PLACEMENTS.length).toBeGreaterThanOrEqual(6);
    const joined = OVERLAY_PLACEMENTS.join(" ").toLowerCase();
    expect(joined).toContain("floating");
    expect(joined).toContain("corner");
    expect(joined.match(/full width/g).length).toBeLessThanOrEqual(2);
  });

  it("offers a spread of text treatments, not just a banner", () => {
    expect(OVERLAY_TREATMENTS.length).toBeGreaterThanOrEqual(8);
    const joined = OVERLAY_TREATMENTS.join(" ").toLowerCase();
    for (const t of ["handwritten", "caption bar", "blunt stat", "split labels", "quote card", "solid banner"]) {
      expect(joined).toContain(t);
    }
  });
});

describe("art director sees awareness", () => {
  it("carries the stage and its guidance into the brief", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x", awareness: "problem_aware" } });
    expect(out).toContain("problem_aware");
    expect(out).toContain(AWARENESS_GUIDANCE.problem_aware);
  });

  /**
   * ⚠️ THIS REPLACES A TEST THAT PASSED WHILE THE FEATURE WAS DEAD.
   *
   * The old assertion hand-fed the reader `{ awareness_level: "most_aware" }` and
   * checked the reader coped. It was green for months. Meanwhile the WRITER
   * (toBoxAngle) copied a field the model never filled, so 0 of 33 live cohort
   * creatives carried an awareness at all and the whole mechanism ran in its
   * no-awareness default on every ad Blot ever built. A fixture that supplies a key
   * no writer produces cannot catch that, by construction.
   *
   * So this runs the real writer and feeds its literal output to the real reader.
   * That is the only shape of test that can fail when the two disagree.
   */
  it("carries awareness from the writer's output into the reader, end to end", () => {
    const proposed = { label: "x", awareness: "most_aware", angle_strategy: "offer" };
    const box = toBoxAngle(proposed);

    expect(box.awareness, "toBoxAngle must keep the field the model actually fills").toBe("most_aware");
    expect(box).not.toHaveProperty("awareness_level");

    const out = buildArtDirectorPrompt({ angle: box });
    expect(out).toContain("most_aware");
    expect(out).toContain(AWARENESS_GUIDANCE.most_aware);
    expect(frameworkForAngle(box)).toBe(frameworkForAwareness("most_aware"));
  });

  it("degrades to the no-awareness default when the model named no stage", () => {
    const box = toBoxAngle({ label: "x" });
    expect(box.awareness).toBeNull();
    expect(() => buildArtDirectorPrompt({ angle: box })).not.toThrow();
  });

  /**
   * ⚠️ THE ASSERTION THE AWARENESS LADDER SPENT V1 FAILING SILENTLY.
   *
   * The map at the top of frameworks.js described this routing from the beginning, and
   * frameworkForAwareness returned HPPA for all five stages behind a TODO because the
   * other three shipped with `slots: []`. So a campaign could agree a stage, store it,
   * print it on the brief and hand it to the art director, and the WORDS came out
   * identical — a decision that looked made and changed nothing downstream.
   *
   * Copy that does not vary by stage is the failure. This is what proves it varies.
   */
  it("gives each awareness stage its own copy structure, not one framework wearing five labels", () => {
    const byStage = Object.fromEntries(
      AWARENESS_STAGES.map((s) => [s, frameworkForAwareness(s)]),
    );

    // The documented ladder, asserted rather than described.
    expect(byStage.unaware.id).toBe("HPPA");
    expect(byStage.problem_aware.id).toBe("HPPA");
    expect(byStage.solution_aware.id).toBe("BAB");
    expect(byStage.product_aware.id).toBe("PROOF_REVERSAL");
    expect(byStage.most_aware.id).toBe("OFFER_URGENCY");

    // Four distinct structures across five stages. HPPA covering the top two is
    // deliberate: both need the scroll stopped first, and what differs is the hook's
    // CONTENT, which the angle supplies, not the SHAPE of the argument.
    const distinct = new Set(Object.values(byStage).map((f) => f.id));
    expect(distinct.size).toBe(4);

    for (const [stage, fw] of Object.entries(byStage)) {
      // A stage routed to an empty stub would generate with no structure at all.
      expect(fw.slots.length, `${stage} → ${fw.id} has no slots`).toBeGreaterThan(0);
      // ⚠️ SLOT 1 IS "HOOK" EVERYWHERE, and it is load-bearing, not cosmetic:
      // renderHookMoves and the HOOK_WARN_MAX length check both key on that literal
      // string, and Meta's ~125-char cut is physics rather than a preference.
      expect(fw.slots[0].name, `${stage} → ${fw.id}`).toBe("HOOK");
      // Every framework has to make one slot carry a citation, or nothing is grounded.
      expect(fw.slots.some((s) => s.requires_citation), `${stage} → ${fw.id}`).toBe(true);
    }

    // And the middle of the ad genuinely differs — that is where the ladder lives.
    expect(byStage.solution_aware.slots.map((s) => s.name)).toEqual(["HOOK", "AFTER", "BRIDGE", "ASK"]);
    expect(byStage.product_aware.slots.map((s) => s.name)).toEqual(["HOOK", "PROOF", "OBJECTION", "ASK"]);
    expect(byStage.most_aware.slots.map((s) => s.name)).toEqual(["HOOK", "STACK", "REASON", "ASK"]);
  });

  it("routes an unknown stage to HPPA rather than to nothing", () => {
    expect(frameworkForAwareness(null).id).toBe("HPPA");
    expect(frameworkForAwareness("wildly_aware").id).toBe("HPPA");
  });

  /**
   * ⚠️ THE MOST-AWARE RUNG IS THE ONE THAT CAN LIE. A fake deadline is the fastest way
   * to lose a warm buyer, so the slot that asks for urgency has to forbid inventing it.
   */
  it("forbids manufacturing urgency on the most-aware rung", () => {
    const fw = frameworkForAwareness("most_aware");
    const reason = fw.slots.find((s) => s.name === "REASON");
    expect(reason.purpose).toMatch(/NEVER a countdown you made up/);
    expect(fw.slots[0].purpose).toMatch(/do NOT invent one/);
  });

  it("offers all three text menus whenever the ad carries text", () => {
    // ⚠️ THREE AXES SINCE 2026-09-09, NOT TWO. The header changed because a menu of
    // containers was answering the question "how is this set" by default — 214 ads in
    // sixty days came back as a pill or a highlight block, with all caps used twice and
    // condensed lettering never. How the words are SET is now its own decision.
    const out = buildArtDirectorPrompt({ angle: { label: "x" }, headline: "STOPS LEAKS" });
    expect(out).toContain("[HOW THE WORDS ARE SET");
    expect(out).toContain("[AND WHAT SITS BEHIND THEM");
    expect(out).toMatch(/VARY BOTH ACROSS THE SET/);
    for (const p of OVERLAY_PLACEMENTS) expect(out).toContain(p);
  });

  // Regression: the old rule sent any headline over 4 words to "a banner, a
  // solid block, or a clean lockup", and the brief pass writes phrases — so
  // essentially every ad came back as a full-width bar.
  it("does not force a phrase into a bar", () => {
    const out = buildArtDirectorPrompt({
      angle: { label: "x" },
      headline: "A pee pad that actually belongs",
    });
    expect(out).toMatch(/staggered highlight blocks|floating plate|negative space/);
    expect(out).not.toMatch(/needs a treatment that gives it a line of its own/);
  });

  it("says nothing about awareness when the angle has none", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x" } });
    expect(out).not.toContain("Reader already knows");
  });
});

describe("carousel card role", () => {
  it("gives each card a different brief", () => {
    const args = { product: { title: "Pee pad" }, angle: { label: "Leak-proof" } };
    const a = buildArtDirectorPrompt({ ...args, cardScene: "Card 1: stop the scroll." });
    const b = buildArtDirectorPrompt({ ...args, cardScene: "Card 2: show the problem." });
    expect(a).not.toBe(b);
    expect(a).toContain("stop the scroll");
    expect(b).toContain("show the problem");
    expect(a).toContain("THIS CARD'S JOB IN THE CAROUSEL");
  });

  it("says nothing about carousels for a single-image ad", () => {
    const p = buildArtDirectorPrompt({ product: { title: "Pee pad" }, angle: { label: "X" } });
    expect(p).not.toContain("CAROUSEL");
  });
});

describe("shot kinds offered to the user", () => {
  it("comes from the same list the art director picks from, so the two can't drift", () => {
    const prompt = buildArtDirectorPrompt({ angle: { label: "x" } });
    for (const name of REGISTER_NAMES) {
      expect(prompt).toContain(name);
    }
  });

  it("drops the studio packshot — it's the deliberate exception, not a suggestion", () => {
    expect(REGISTER_NAMES.some((n) => n.startsWith("studio packshot"))).toBe(false);
    // Still on the art director's own menu, just not offered to the user.
    expect(buildArtDirectorPrompt({ angle: { label: "x" } })).toContain("studio packshot");
  });

  it("is names only, not the explanatory half", () => {
    for (const name of REGISTER_NAMES) {
      expect(name).not.toContain(" - ");
      expect(name.length).toBeLessThan(30);
    }
  });

  it("offers enough kinds to be a real choice", () => {
    expect(REGISTER_NAMES.length).toBeGreaterThanOrEqual(4);
    expect(REGISTER_NAMES).toContain("before / after");
  });
});

describe("spreading a set across registers", () => {
  it("gives consecutive ads different starting registers", () => {
    const seen = [0, 1, 2, 3].map(registerForAdIndex);
    expect(new Set(seen).size).toBe(4);
  });

  it("never assigns the studio packshot — it argues nothing", () => {
    for (let i = 0; i < 20; i++) {
      expect(registerForAdIndex(i)).not.toMatch(/^studio packshot/);
    }
  });

  it("wraps around rather than running out", () => {
    expect(registerForAdIndex(0)).toBe(registerForAdIndex(REGISTER_NAMES.length));
  });

  it("survives a missing or odd ad index", () => {
    expect(registerForAdIndex(undefined)).toBe(REGISTER_NAMES[0]);
    expect(registerForAdIndex(-3)).toBeTruthy();
  });

  it("is a starting point, not an order — forcing one is how every ad became a packshot", () => {
    const p = buildArtDirectorPrompt({ angle: { label: "x" }, assignedRegister: "before / after" });
    expect(p).toContain('slot in the set is "before / after"');
    expect(p).toMatch(/starting point,\s+not an order/);
  });

  it("says nothing about a slot when none was assigned", () => {
    expect(buildArtDirectorPrompt({ angle: { label: "x" } })).not.toContain("slot in the set");
  });
});

describe("staying out of the other ads' territory", () => {
  // The rotation alone was not enough. Dogfooding a four-ad set, the ad assigned
  // "problem moment" staged the old pad beside the new one, and the ad assigned
  // "before / after" staged the same split: two register labels, one photograph.
  // Every slot is known before any ad generates, so each can be told the others.
  it("names what the other ads are taking", () => {
    const p = buildArtDirectorPrompt({
      angle: { label: "x" },
      assignedRegister: "problem moment",
      peerRegisters: ["before / after", "payoff in use"],
    });
    expect(p).toContain('"before / after", "payoff in use"');
    expect(p).toContain("Stay out of their territory");
  });

  it("judges the picture, not the label", () => {
    // The whole failure mode: a "problem moment" staged as old-beside-new IS a
    // before/after however it is labelled, so the instruction has to say so.
    const p = buildArtDirectorPrompt({ angle: { label: "x" }, peerRegisters: ["before / after"] });
    expect(p).toContain("the finished PICTURE, not just the label");
  });

  it("says nothing when this is the only ad", () => {
    expect(buildArtDirectorPrompt({ angle: { label: "x" }, assignedRegister: "problem moment" }))
      .not.toContain("Stay out of their territory");
  });
});
