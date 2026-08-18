/**
 * The carousel that showed four pictures and said one thing.
 *
 * ⚠️ THE REAL BUILD. Dogfooded 2026-08-18, a four-card Blot carousel, after the
 * beats had already fixed the pictures:
 *
 *   card 1: "Still building Meta ads by hand?"
 *   card 2: "Why are your Meta ads bleeding cash?"
 *   card 3: "Still building Meta ads by hand?"
 *   card 4: "Still building Meta ads by hand?"
 *
 * The images were genuinely four different things — a campaign card, a desk of
 * sticky notes, a software panel, a flat violet close. The headline is the part
 * people actually read, and they read it three times.
 *
 * Each card DID get its own beat and its own copy job. That was necessary and
 * insufficient: two cards can each argue their own beat and still open with the
 * same sentence. "No two cards say the same thing" is a constraint BETWEEN cards,
 * and N concurrent calls that cannot see each other cannot enforce one — every
 * card was handed the same angle, product and brand and answered the same way.
 *
 * These tests cover the parts that are ours: how a model's answer is indexed and
 * degraded, and the duplicate detector that keeps the failure observable.
 */

import { describe, it, expect } from "vitest";
import { repeatedLines, mapCardLines } from "../planCardLines";

describe("placing the model's answers onto the cards", () => {
  // ⚠️ THE OFF-BY-ONE THAT UNDID THE WHOLE PASS. The prompt lists cards as
  // "Card 1 … Card 4" because that is how a person reads a carousel, so the model
  // answers with card_index 1-4. Indexing a 0-based array by that left slot 0
  // null and pushed the last line past the end — every card then fell back to
  // writing its own headline and the set converged exactly as before. Verified
  // live 2026-08-18: four good distinct lines returned, three copies of one
  // shipped. A silent off-by-one is worse than a failure, which would be logged.
  const ONE_BASED = [
    { card_index: 1, headline: "Fire your Meta ads agency" },
    { card_index: 2, headline: "$3k a month for a PDF report" },
    { card_index: 3, headline: "Blot plans, builds and runs it" },
    { card_index: 4, headline: "Try Blot free and keep the $3k" },
  ];

  it("ignores a 1-based card_index and uses swipe order", () => {
    const out = mapCardLines(ONE_BASED, 4);
    expect(out.map((c) => c?.headline)).toEqual([
      "Fire your Meta ads agency",
      "$3k a month for a PDF report",
      "Blot plans, builds and runs it",
      "Try Blot free and keep the $3k",
    ]);
  });

  it("fills every slot, so no card falls back to writing its own", () => {
    expect(mapCardLines(ONE_BASED, 4).every(Boolean)).toBe(true);
  });

  it("puts the headline on the image when no separate line was written", () => {
    const [card] = mapCardLines([{ headline: "Fire your agency" }], 1);
    expect(card.on_image).toBe("Fire your agency");
  });

  it("keeps a shorter on-image line when one was written", () => {
    const [card] = mapCardLines([{ headline: "Try Blot free and keep the $3k", on_image: "Try free" }], 1);
    expect(card.on_image).toBe("Try free");
  });

  // A short answer degrades card by card rather than failing the carousel.
  it("leaves the tail null when the model returned too few", () => {
    const out = mapCardLines([{ headline: "One" }, { headline: "Two" }], 4);
    expect(out).toHaveLength(4);
    expect(out[2]).toBeNull();
    expect(out[3]).toBeNull();
  });

  it("never returns more slots than there are cards", () => {
    expect(mapCardLines(ONE_BASED, 2)).toHaveLength(2);
  });

  // ⚠️ LENGTH IS TRIMMED, NEVER REJECTED. A schema max fails the WHOLE object, so
  // one long line loses all four and the carousel writes its own converged set —
  // reproduced 2026-08-18, Lolliday failed validation on all three attempts while
  // two other accounts passed. artDirectAd already carried this lesson.
  it("trims a long line instead of losing the set", () => {
    const long = "Florals styled for your exact theme and delivered to your venue and set up before a single guest arrives";
    const [card] = mapCardLines([{ headline: long }], 1);
    expect(card).not.toBeNull();
    expect(card.headline.length).toBeLessThanOrEqual(80);
    // Cut at a word boundary, never mid-word.
    expect(long).toContain(card.headline);
    expect(card.headline).not.toMatch(/\s$/);
  });

  // ⚠️ Live 2026-08-18: "…invitations under one roof in" — the cut landed after a
  // preposition and the line simply stopped. A person would not end there.
  it("does not leave the line dangling on a preposition", () => {
    const [card] = mapCardLines([{
      headline: "Lolliday handles florals, balloons, cake, and invitations under one roof in Atlanta",
    }], 1);
    expect(card.headline).not.toMatch(/\b(in|on|of|to|and|the|a|with|under|for)$/i);
    expect(card.headline.length).toBeLessThanOrEqual(80);
  });

  it("keeps the words on the picture shorter than the headline", () => {
    const [card] = mapCardLines([{
      headline: "Florals handled from the first sketch to the last centrepiece on the night",
      on_image: "Florals handled from the first sketch to the last centrepiece on the night",
    }], 1);
    expect(card.on_image.length).toBeLessThanOrEqual(48);
  });

  it("survives a malformed answer", () => {
    expect(mapCardLines(null, 3)).toEqual([null, null, null]);
    expect(mapCardLines([{ headline: "" }, {}], 2)).toEqual([null, null]);
  });
});

describe("spotting the repeat", () => {
  it("catches the real set that shipped", () => {
    const dupes = repeatedLines([
      { headline: "Still building Meta ads by hand?" },
      { headline: "Why are your Meta ads bleeding cash?" },
      { headline: "Still building Meta ads by hand?" },
      { headline: "Still building Meta ads by hand?" },
    ]);
    // Cards 3 and 4 both repeat card 1.
    expect(dupes).toEqual([[0, 2], [0, 3]]);
  });

  // ⚠️ WORDS, NOT STRINGS. An exact-match check passes the case that matters: the
  // model rarely repeats a line character for character, it repeats the sentence
  // with a word moved.
  it("catches a repeat wearing different words", () => {
    const dupes = repeatedLines([
      { headline: "Still building Meta ads by hand?" },
      { headline: "Still building your Meta ads by hand" },
    ]);
    expect(dupes).toHaveLength(1);
  });

  // ⚠️ A SUBSET IS A REPEAT, and an exact-key check missed the sets that actually
  // shipped. Live 2026-08-18: "Agency results. No agency bill." next to "Agency
  // results. No agency." next to "Agency results, no agency." — three cards, one
  // idea, and nothing flagged because one word differed.
  it("catches a line that only drops a word from another", () => {
    const dupes = repeatedLines([
      { headline: "Agency results. No agency bill." },
      { headline: "Agency results. No agency." },
    ]);
    expect(dupes).toHaveLength(1);
  });

  it("leaves a genuinely different set alone", () => {
    const dupes = repeatedLines([
      { headline: "Meta ads on autopilot" },
      { headline: "Ten hours a week, gone" },
      { headline: "One chat builds the campaign" },
      { headline: "Start free today" },
    ]);
    expect(dupes).toEqual([]);
  });

  it("says nothing about an empty or absent set", () => {
    expect(repeatedLines(null)).toEqual([]);
    expect(repeatedLines([])).toEqual([]);
    expect(repeatedLines([{ headline: "" }, { headline: null }])).toEqual([]);
  });

  it("reads a plain array of strings too", () => {
    expect(repeatedLines(["Same line", "Same line"])).toHaveLength(1);
  });
});
