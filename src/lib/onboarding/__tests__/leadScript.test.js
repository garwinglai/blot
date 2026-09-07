import { describe, it, expect } from "vitest";
import {
  EVENT,
  buildConversation,
  needsWaiting,
  nextSurveyQuestion,
  surveyAnswers,
} from "../leadScript";
import { SCRIPT, SURVEY_QUESTIONS } from "@/content/onboardingScript";

/**
 * ⚠️ THIS REDUCER IS THE BRAIN OF /start, SO IT CARRIES THE WEIGHT A MODEL WOULD
 * HAVE. There is no LLM on the public page: every sentence a stranger reads
 * comes out of buildConversation. A branch that is wrong here is not a degraded
 * answer, it is a dead end on the one surface where someone is deciding whether
 * Blot can think.
 */

const confirmed = [{ t: EVENT.SITE_CONFIRMED }];
const answer = (q, v, other) => ({ t: EVENT.SURVEY_ANSWER, q, v, ...(other ? { other } : {}) });
const allAnswers = SURVEY_QUESTIONS.map((q) => answer(q.key, q.options[0].value));
const ready = { t: EVENT.ANALYSIS_READY, brand: true, audit: true };

const text = (result) => result.messages.map((m) => m.text).join("\n");
/** The cards, by type, in the order the reducer offers them. */
const types = (result) => result.cards.map((c) => c.type);
const cardOf = (result, type) => result.cards.find((c) => c.type === type) || null;

describe("before the site is confirmed", () => {
  it("says nothing at all", () => {
    // The confirm card is its own centered screen. A transcript that had already
    // started talking would render a conversation behind a question that has not
    // been answered yet.
    expect(buildConversation([])).toEqual({ messages: [], cards: [] });
  });

  it("ignores events that arrived out of order", () => {
    const result = buildConversation([answer("adsManagedBy", "me")]);
    expect(result.messages).toEqual([]);
    expect(result.cards).toEqual([]);
  });
});

describe("the survey", () => {
  it("opens with the confirmation lines and the first question", () => {
    const result = buildConversation(confirmed);
    expect(text(result)).toContain(SCRIPT.confirmed[0]);
    expect(result.cards).toEqual([{ type: "survey", question: SURVEY_QUESTIONS[0] }]);
  });

  it("asks who runs their ads FIRST and how they found us LAST", () => {
    // ⚠️ USER'S CALL, AND IT IS NOT CosmETIC. The first two questions change what
    // Blot recommends, so they belong in a conversation about the visitor's own
    // business. Attribution is the only one that is purely for us, so it does
    // not get to open the relationship by taking something.
    expect(SURVEY_QUESTIONS[0].key).toBe("adsManagedBy");
    expect(SURVEY_QUESTIONS[SURVEY_QUESTIONS.length - 1].key).toBe("acquisitionSource");
  });

  it("walks one question at a time", () => {
    const t = [...confirmed, answer("adsManagedBy", "agency")];
    expect(cardOf(buildConversation(t), "survey").question.key).toBe("monthlyAdBudget");
  });

  it("echoes the answer as words, not as a stored value", () => {
    const t = [...confirmed, answer("adsManagedBy", "agency")];
    const echo = buildConversation(t).messages.find((m) => m.from === "you");
    expect(echo.text).toBe("An agency");
  });

  /**
   * ⚠️ THE SURVEY ASKS FOR NOTHING ON ITS WAY OUT, AND THAT IS THE FIX THIS TEST
   * PINS. It used to hand straight to the integrations card, so a visitor was
   * asked for their Meta account roughly forty seconds before Blot had shown
   * them anything. The ask now waits for the read to land.
   */
  it("does NOT ask for an account before the analysis has landed", () => {
    const result = buildConversation([...confirmed, ...allAnswers]);
    expect(text(result)).toContain(SCRIPT.surveyDone[0]);
    expect(types(result)).toEqual(["questions"]);
    expect(text(result)).not.toContain(SCRIPT.ready.review);
  });

  it("collects answers in the shape onboarding_state.survey already uses", () => {
    // The claim hands this straight to the existing surveyColumns writer, so the
    // keys have to match what that writer expects, free text included.
    const t = [answer("adsManagedBy", "agency"), answer("acquisitionSource", "other", "A podcast")];
    expect(surveyAnswers(t)).toEqual({
      adsManagedBy: "agency",
      acquisitionSource: "other",
      acquisitionSourceOther: "A podcast",
    });
  });

  it("nextSurveyQuestion is null when everything is answered", () => {
    expect(nextSurveyQuestion(allAnswers)).toBeNull();
  });
});

/**
 * ⚠️ THE INTEGRATIONS CARD WAS REMOVED 2026-08-31 AND ITS TESTS WITH IT. Connect
 * Meta and Connect Shopify could never connect anything before signup — a token
 * needs an owner — so both buttons routed to the signup form and the card's own
 * copy had to admit it. What is left of it is one test: a stored transcript
 * still carrying the event must replay cleanly rather than crash, because leads
 * created before the removal still exist.
 */
describe("a transcript from before the integrations card was removed", () => {
  const base = [...confirmed, ...allAnswers, ready];

  it("replays without the retired event contributing anything", () => {
    const withEvent = buildConversation([...base, { t: EVENT.INTEGRATIONS, connected: [] }]);
    const without = buildConversation(base);
    expect(text(withEvent)).toBe(text(without));
  });

  it("still reaches the door", () => {
    const result = buildConversation([...base, { t: EVENT.INTEGRATIONS, connected: ["Meta"] }]);
    expect(result.cards).toEqual([{ type: "finish" }]);
  });
});

describe("the wait", () => {
  const base = [...confirmed, ...allAnswers];

  it("asks for a waiting event exactly once", () => {
    expect(needsWaiting(base)).toBe(true);
    expect(needsWaiting([...base, { t: EVENT.WAITING }])).toBe(false);
  });

  it("never asks for one after the analysis has landed", () => {
    expect(needsWaiting([...base, { t: EVENT.ANALYSIS_READY, brand: true, audit: true }])).toBe(false);
  });

  it("offers the curated questions", () => {
    const result = buildConversation([...base, { t: EVENT.WAITING }]);
    expect(types(result)).toEqual(["questions"]);
    expect(cardOf(result, "questions").items).toHaveLength(SCRIPT.questions.items.length);
  });

  it("prints the written answer and drops the question from the card", () => {
    // ⚠️ TAKEN FROM THE SCRIPT, NOT NAMED. This used to hard-code "cost" and
    // broke the day that question was deleted — a copy edit failing a reducer
    // test tells you nothing about the reducer. The behaviour under test is
    // "whichever question was asked", so the test asks whichever exists.
    const [first] = SCRIPT.questions.items;
    const t = [...base, { t: EVENT.WAITING }, { t: EVENT.QUESTION, id: first.id }];
    const result = buildConversation(t);
    /**
     * ⚠️ EVERY BLOCK, NOT THE ANSWER AS ONE VALUE. An answer is a LIST of
     * messages now — each entry becomes its own bubble so a long answer arrives a
     * beat at a time instead of as one paragraph. `concat` keeps this agnostic
     * about the shape, the same way the test takes the question from the script
     * rather than naming one: the behaviour under test is "the written answer is
     * printed", and that is true whether it is one string or four.
     */
    for (const line of [].concat(first.a)) expect(text(result)).toContain(line);
    expect(cardOf(result, "questions").items.map((i) => i.id)).not.toContain(first.id);
  });

  it("gives every block of an answer its own message", () => {
    // The point of splitting them. One bubble holding six sentences of prose is
    // the shape people skim past, and it was what these used to be.
    const multi = SCRIPT.questions.items.find((q) => Array.isArray(q.a) && q.a.length > 1);
    const t = [...base, { t: EVENT.WAITING }, { t: EVENT.QUESTION, id: multi.id }];
    const answers = buildConversation(t).messages.filter((m) => m.id.startsWith(`a-${multi.id}-`));
    expect(answers).toHaveLength(multi.a.length);
    // Distinct ids, or React reuses one bubble for two lines.
    expect(new Set(answers.map((m) => m.id)).size).toBe(multi.a.length);
  });

  it("has no card left once every question has been asked", () => {
    const t = [
      ...base,
      { t: EVENT.WAITING },
      ...SCRIPT.questions.items.map((q) => ({ t: EVENT.QUESTION, id: q.id })),
    ];
    expect(buildConversation(t).cards).toEqual([]);
  });

  it("ignores a question id that no longer exists in the script", () => {
    // Copy gets edited. A stored event pointing at a deleted question must not
    // take the whole conversation down with it.
    const t = [...base, { t: EVENT.WAITING }, { t: EVENT.QUESTION, id: "deleted_one" }];
    expect(() => buildConversation(t)).not.toThrow();
  });

  /**
   * ⚠️ THE REGRESSION THIS FILE EXISTS FOR. An earlier design passed
   * "analysis finished" in as a live flag, which meant the waiting line vanished
   * from the transcript the instant the analysis landed — deleting a sentence
   * the visitor had already read, mid-scroll. Reading it as an EVENT is what
   * makes the record permanent.
   */
  it("keeps the waiting line on screen after the analysis lands", () => {
    const t = [
      ...base,
      { t: EVENT.WAITING },
      { t: EVENT.ANALYSIS_READY, brand: true, audit: true },
    ];
    expect(text(buildConversation(t))).toContain(SCRIPT.waiting);
  });
});

describe("the analysis landing", () => {
  const base = [...confirmed, ...allAnswers];

  /**
   * ⚠️ THE ORDER INSIDE THIS ONE EVENT IS THE PRODUCT DECISION. Blot says the
   * read is done, points at it on the left, and only THEN asks for accounts. An
   * ask that arrives before the proof is the thing this whole reorder removed,
   * so the sequence is asserted rather than merely the presence of the lines.
   */
  it("shows the work, points at it, and only then asks", () => {
    const result = buildConversation([...base, ready]);
    const said = text(result);
    expect(said).toContain(SCRIPT.ready.both);
    expect(said).toContain(SCRIPT.ready.review);
    // ⚠️ AND NOTHING IS ASKED OF THEM. The connect pitch used to follow this
    // line; it went with the card that could have honoured it.
    expect(said).not.toMatch(/[Cc]onnect your accounts/);
    // The read is in and the survey is answered, so the only card left is the door.
    expect(result.cards).toEqual([{ type: "finish" }]);
    // And nothing tells them about questions they have already finished.
    expect(said).not.toContain(SCRIPT.ready.surveyOpen);
  });

  it("admits which half is missing rather than papering over it", () => {
    const brandOnly = buildConversation([...base, { t: EVENT.ANALYSIS_READY, brand: true, audit: false }]);
    expect(text(brandOnly)).toContain(SCRIPT.ready.brandOnly);

    const pageOnly = buildConversation([...base, { t: EVENT.ANALYSIS_READY, brand: false, audit: true }]);
    expect(text(pageOnly)).toContain(SCRIPT.ready.pageOnly);
  });

  it("says plainly when it got nothing, and still offers a way forward", () => {
    const dead = { t: EVENT.ANALYSIS_READY, brand: false, audit: false };
    const result = buildConversation([...base, dead]);
    expect(text(result)).toContain(SCRIPT.failed[0]);
    // No "have a look on the left" when there is nothing on the left to look at.
    expect(text(result)).not.toContain(SCRIPT.ready.review);
    // Still a door: the brand kit and the re-read both work from inside.
    expect(result.cards).toEqual([{ type: "finish" }]);
  });
});

/**
 * ⚠️ THE DEAD END THIS SECTION EXISTS FOR. The read used to be announced only
 * once all three questions were answered, so a visitor who did not want to
 * answer them watched the panel on the left fill up completely while the
 * conversation sat on question one with no way forward. Every card was behind a
 * survey nobody had agreed to take.
 */
describe("the analysis landing on a survey nobody answered", () => {
  const skipped = [...confirmed, ready];

  it("still says the read is done", () => {
    const said = text(buildConversation(skipped));
    expect(said).toContain(SCRIPT.ready.both);
    expect(said).toContain(SCRIPT.ready.review);
  });

  it("keeps the question open and puts the door underneath it", () => {
    const result = buildConversation(skipped);
    expect(types(result)).toEqual(["survey", "finish"]);
    // The question they are actually on, not a restart.
    expect(cardOf(result, "survey").question.key).toBe(SURVEY_QUESTIONS[0].key);
  });

  it("says the questions are not a gate", () => {
    expect(text(buildConversation(skipped))).toContain(SCRIPT.ready.surveyOpen);
  });

  it("holds the door open through a half-answered survey", () => {
    const half = [...confirmed, answer(SURVEY_QUESTIONS[0].key, SURVEY_QUESTIONS[0].options[0].value), ready];
    const result = buildConversation(half);
    expect(types(result)).toEqual(["survey", "finish"]);
    expect(cardOf(result, "survey").question.key).toBe(SURVEY_QUESTIONS[1].key);
  });

  it("drops to the door alone once they answer the rest", () => {
    const finished = [...confirmed, ready, ...allAnswers];
    const result = buildConversation(finished);
    expect(types(result)).toEqual(["finish"]);
    // ⚠️ AND THE LINE STAYS. It was true when it was said, and this transcript
    // is a record rather than a status display — same rule as the waiting line.
    expect(text(result)).toContain(SCRIPT.ready.surveyOpen);
    // Answering after the fact still gets the handoff, in the order it happened.
    expect(text(result)).toContain(SCRIPT.surveyDone[0]);
  });

  it("says it even when both halves failed, because the door is still there", () => {
    const dead = [...confirmed, { t: EVENT.ANALYSIS_READY, brand: false, audit: false }];
    const result = buildConversation(dead);
    expect(text(result)).toContain(SCRIPT.failed[0]);
    expect(types(result)).toEqual(["survey", "finish"]);
  });

  /**
   * ⚠️ ONE CARD WHILE A QUESTION IS OPEN AND THE READ HAS NOT LANDED. Stacking
   * the curated questions under a live survey question is not a conversation,
   * it is a form.
   */
  it("does not stack the curated questions under a live survey question", () => {
    expect(types(buildConversation(confirmed))).toEqual(["survey"]);
  });
});

describe("resume", () => {
  it("is a pure function of the transcript", () => {
    // Someone reloads mid-flow and gets the identical screen
    // back, not an approximation. This is the whole reason stage lives on the
    // row and the conversation lives in the event list.
    const t = [...confirmed, ...allAnswers, { t: EVENT.WAITING }];
    expect(buildConversation(t)).toEqual(buildConversation([...t]));
  });

  it("never repeats a line when the same transcript is rendered twice", () => {
    const t = [...confirmed, ...allAnswers, ready];
    const ids = buildConversation(t).messages.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("survives a malformed event without losing the conversation", () => {
    const t = [...confirmed, null, { t: "who_knows" }, ...allAnswers];
    expect(types(buildConversation(t))).toEqual(["questions"]);
  });
});

describe("the copy itself", () => {
  /**
   * ⚠️ EXHAUSTIVE BY CONSTRUCTION, NOT BY A HAND-MAINTAINED LIST. This started as
   * a literal array of every key, and it went stale the first time the script
   * changed shape: `ready.wall` moved onto the finish card and the list kept
   * pointing at a key that no longer existed, so three house rules silently
   * stopped being checked on the new copy. Walking SCRIPT means a sentence added
   * tomorrow is covered without anyone remembering to add it here.
   *
   * ⚠️ FUNCTIONS ARE CALLED, NOT SKIPPED. Count-dependent copy (`wall.some`) is
   * still copy, and its singular and plural branches are different sentences —
   * skipping them would leave the most-read line on the last card unguarded.
   */
  function everyLine(node, out = []) {
    if (typeof node === "string") out.push(node);
    else if (typeof node === "function") out.push(node(4), node(1));
    else if (Array.isArray(node)) node.forEach((n) => everyLine(n, out));
    else if (node && typeof node === "object") Object.values(node).forEach((n) => everyLine(n, out));
    return out;
  }

  const everything = everyLine(SCRIPT);

  it("finds every sentence, including the ones behind a function", () => {
    // A guard that walks nothing passes everything. This is the guard's guard.
    expect(everything.length).toBeGreaterThan(20);
    expect(everything).toContain(SCRIPT.waiting);
    expect(everything).toContain(SCRIPT.ready.review);
    expect(everything).toContain(SCRIPT.wall.some(4));
    expect(everything).toContain(SCRIPT.wall.none);
  });

  it("uses no em dashes or semicolons", () => {
    // House rule for every piece of UI copy in the app (CLAUDE.md).
    for (const line of everything) {
      expect(line, line).not.toMatch(/[—;]/);
    }
  });

  /**
   * ⚠️ TWO PROMISES THIS SURFACE MUST NOT MAKE.
   *
   * There is no free trial (the product is free credits then a paywall), and
   * Blot cannot measure anyone's conversion rate — it measures load speed with
   * Google's number and JUDGES conversion design. Both were in the original
   * brief and both were pulled for this reason. A stranger who already runs ads
   * is the single reader most likely to check.
   */
  it("promises no free trial", () => {
    for (const line of everything) {
      expect(line.toLowerCase(), line).not.toContain("free trial");
    }
  });

  it("never claims to measure their conversion rate", () => {
    for (const line of everything) {
      expect(line.toLowerCase(), line).not.toContain("conversion rate");
    }
  });
});
