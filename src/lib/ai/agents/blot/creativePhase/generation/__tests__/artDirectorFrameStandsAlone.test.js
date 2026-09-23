/**
 * The frame has to work with no copy beside it, and a redraw has to be told what was wrong.
 *
 * ⚠️ THE PICTURE IS OFTEN THE WHOLE AD, and that is a fact about the medium rather than a
 * rule anyone invented. Meta's own placement specs: in Reels and Stories the DESCRIPTION
 * does not render at all, and the recommended body copy for Facebook Reels is about 40
 * characters. So across a real delivery mix, a large share of the people who see an ad see
 * the picture and almost nothing else — while every fix this flow has shipped for "the ad
 * never says what it is" went into the copy.
 *
 * ⚠️ AND A REDRAW USED TO BE TOLD ONLY "this shot did not land". The faults were computed
 * to DECIDE the redraw and then thrown away, so a frame rejected for saying nothing came
 * back saying nothing in a different register — live 2026-09-22, twice in a row. Asking a
 * model to guess at a reason we were holding is not a prompt problem, it is a wiring one.
 */
import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const base = {
  product: { title: "Blot", price_cents: 5900 },
  business: { name: "Blot", industry: "software", audience: "founders running their own Meta ads" },
  angle: { angle: "You can't tell where the money went", angle_strategy: "pain", awareness: "problem_aware" },
  headline: "You spent the budget. Can you say what it actually bought?",
};

describe("the frame is designed to stand alone", () => {
  it("states the placement fact, not just the preference", () => {
    const out = buildArtDirectorPrompt(base);
    expect(out).toMatch(/Reels and Stories/i);
    expect(out).toMatch(/description is not shown/i);
    expect(out).toMatch(/40 characters/);
  });

  // The test a designer can actually solve for: a reader, a second, and nothing else.
  it("sets the bar as what one reader gets from the picture alone", () => {
    expect(buildArtDirectorPrompt(base)).toMatch(/only this frame[\s\S]{0,120}what is being sold/i);
  });
});

describe("a redraw is told why", () => {
  const faults = [
    "nothing in the frame said what is being sold, so a stranger seeing only the picture learns nothing about it",
    '"retargeting" is trade jargon the reader would not use',
  ];

  it("carries every fault into the replacement brief", () => {
    const out = buildArtDirectorPrompt({ ...base, replacingDirection: "A dark status panel with four spend rows.", replacingFaults: faults });
    expect(out).toContain("What was wrong with it:");
    for (const f of faults) expect(out).toContain(f);
  });

  /** A different register carrying the same fault is the failure this exists to stop. */
  it("says that changing the register is not by itself the fix", () => {
    const out = buildArtDirectorPrompt({ ...base, replacingDirection: "A dark status panel.", replacingFaults: faults });
    expect(out).toMatch(/new register that repeats the same fault is not a fix/i);
  });

  it("says nothing extra on a first draft or a redraw with no fault to report", () => {
    expect(buildArtDirectorPrompt(base)).not.toContain("What was wrong with it:");
    expect(buildArtDirectorPrompt({ ...base, replacingDirection: "A dark panel.", replacingFaults: [] }))
      .not.toContain("What was wrong with it:");
    expect(buildArtDirectorPrompt({ ...base, replacingDirection: "A dark panel.", replacingFaults: ["   "] }))
      .not.toContain("What was wrong with it:");
  });
});
