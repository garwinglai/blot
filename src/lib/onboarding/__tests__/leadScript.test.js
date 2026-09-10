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
    expect(types(result)).toContain("finish");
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
     * messages — each entry becomes its own bubble so it arrives a beat at a
     * time instead of as one paragraph. An entry is a string or a
     * `{ text, bullets }` pair, and this stays agnostic about which, the same
     * way it takes the question from the script rather than naming one: the
     * behaviour under test is "the written answer is printed".
     */
    for (const entry of [].concat(first.a)) {
      expect(text(result)).toContain(typeof entry === "string" ? entry : entry.text);
    }
    expect(cardOf(result, "questions").items.map((i) => i.id)).not.toContain(first.id);
  });

  /**
   * ⚠️ THE BULLETS RIDE ON THE MESSAGE, NOT INSIDE ITS TEXT. Encoding them into
   * the string would mean Transcript parsing prose back into a list at render
   * time, and the first answer containing a stray dash would render as a list of
   * one. The reducer carries the array through untouched.
   */
  it("carries an entry's bullets onto its message", () => {
    const withList = SCRIPT.questions.items.find((q) =>
      [].concat(q.a).some((entry) => entry?.bullets?.length),
    );
    const t = [...base, { t: EVENT.WAITING }, { t: EVENT.QUESTION, id: withList.id }];
    const messages = buildConversation(t).messages.filter((m) => m.id.startsWith(`a-${withList.id}-`));
    const source = [].concat(withList.a).find((entry) => entry?.bullets?.length);
    expect(messages.some((m) => m.bullets === source.bullets)).toBe(true);
    // A plain-string entry gets no `bullets` key at all rather than an empty one.
    const plain = [].concat(withList.a).findIndex((entry) => typeof entry === "string");
    if (plain >= 0) expect(messages[plain].bullets).toBeUndefined();
  });

  /**
   * ⚠️ ASSERTED FOR EVERY QUESTION, NOT FOR WHICHEVER ONE HAPPENS TO BE LONG.
   * This used to hunt for an answer with more than one entry and then check it,
   * which made a copy edit fail a reducer test: the answers were shortened to a
   * single entry each and `find` returned undefined. One entry in, one message
   * out is the same invariant and it holds at any length.
   */
  it("gives every block of an answer its own message", () => {
    for (const item of SCRIPT.questions.items) {
      const t = [...base, { t: EVENT.WAITING }, { t: EVENT.QUESTION, id: item.id }];
      const answers = buildConversation(t).messages.filter((m) => m.id.startsWith(`a-${item.id}-`));
      expect(answers).toHaveLength([].concat(item.a).length);
      // Distinct ids, or React reuses one bubble for two lines.
      expect(new Set(answers.map((m) => m.id)).size).toBe(answers.length);
    }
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
    // ⚠️ brandNoPage, NOT `both`, BECAUSE LANDING PAGES ARE SWITCHED OFF. The
    // two-half lines are asserted in leadScriptLandingOn.test.js, which mocks
    // the flag on. See landingPageEnabled.js.
    expect(said).toContain(SCRIPT.ready.brandNoPage);
    expect(said).toContain(SCRIPT.ready.review);
    // ⚠️ AND NOTHING IS ASKED OF THEM. The connect pitch used to follow this
    // line; it went with the card that could have honoured it.
    expect(said).not.toMatch(/[Cc]onnect your accounts/);
    // ⚠️ THE QUESTIONS ARE STILL THERE, WITH THE DOOR UNDER THEM. This asserted
    // the door ALONE, which is the behaviour that was reported as a bug: the
    // curated questions vanished the instant the read landed, taking the thing
    // the visitor was mid-way through reading off the screen as a reward for
    // waiting. They outlive the read now — see pickCards.
    expect(types(result)).toEqual(["questions", "finish"]);
    // And nothing tells them about questions they have already finished.
    expect(said).not.toContain(SCRIPT.ready.surveyOpen);
  });

  // ⚠️ "ADMITS WHICH HALF IS MISSING" MOVED TO leadScriptLandingOn.test.js. It
  // only means anything when there are two halves, and with landing pages off
  // there is one. Asserting it here would have been asserting that Blot
  // apologises for a page it never tried to open.

  it("says plainly when it got nothing, and still offers a way forward", () => {
    const dead = { t: EVENT.ANALYSIS_READY, brand: false, audit: false };
    const result = buildConversation([...base, dead]);
    expect(text(result)).toContain(SCRIPT.failed[0]);
    // No "have a look on the left" when there is nothing on the left to look at.
    expect(text(result)).not.toContain(SCRIPT.ready.review);
    // Still a door: the brand kit and the re-read both work from inside, with
    // the questions they have not asked yet still above it.
    expect(types(result)).toEqual(["questions", "finish"]);
  });
});

/**
 * ⚠️ THE DEAD END THIS SECTION EXISTS FOR. The read used to be announced only
 * once all three questions were answered, so a visitor who did not want to
 * answer them watched the panel on the left fill up completely while the
 * conversation sat on question one with no way forward. Every card was behind a
 * survey nobody had agreed to take.
 */
/**
 * ⚠️ THE CURATED QUESTIONS DO NOT CLOSE WHEN THE READ LANDS. They used to, and
 * it was reported as a bug: someone reading the answer to question two watched
 * question three disappear from under their cursor the moment the analysis
 * finished. Nothing about the read makes "what can Blot do" a less reasonable
 * thing to wonder.
 */
describe("the curated questions after the read", () => {
  const base = [...confirmed, ...allAnswers];

  it("keeps the ones they have not asked, with the door underneath", () => {
    const result = buildConversation([...base, ready]);
    expect(types(result)).toEqual(["questions", "finish"]);
    expect(cardOf(result, "questions").items).toHaveLength(SCRIPT.questions.items.length);
  });

  it("still drops each one as it is asked", () => {
    const asked = { t: EVENT.QUESTION, id: SCRIPT.questions.items[0].id };
    const result = buildConversation([...base, ready, asked]);
    const items = cardOf(result, "questions").items;
    expect(items).toHaveLength(SCRIPT.questions.items.length - 1);
    expect(items.map((i) => i.id)).not.toContain(SCRIPT.questions.items[0].id);
  });

  it("leaves the door alone once every question has been asked", () => {
    const all = SCRIPT.questions.items.map((q) => ({ t: EVENT.QUESTION, id: q.id }));
    const result = buildConversation([...base, ready, ...all]);
    expect(types(result)).toEqual(["finish"]);
  });

  // ⚠️ AND NOT BESIDE A LIVE SURVEY QUESTION. Two things to answer at once is a
  // form. The survey wins the slot; the door still goes under it.
  it("stays out of the way while a survey question is open", () => {
    expect(types(buildConversation([...confirmed, ready]))).toEqual(["survey", "finish"]);
  });
});

describe("the analysis landing on a survey nobody answered", () => {
  const skipped = [...confirmed, ready];

  it("still says the read is done", () => {
    const said = text(buildConversation(skipped));
    expect(said).toContain(SCRIPT.ready.brandNoPage);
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
    // The SURVEY is done, so it goes. The curated questions are not a survey
    // and stay until they have all been asked.
    expect(types(result)).toEqual(["questions", "finish"]);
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

  /**
   * ⚠️ THIRD GRADE READING LEVEL, MEASURED ON SENTENCE LENGTH. Owner's call
   * 2026-09-10. Reading level is mostly sentence length plus word length, and
   * of the two only sentence length is worth guarding here: this reader's own
   * vocabulary includes "pixel" and "margin", so a syllable count would fail on
   * exactly the words that must stay (see the note at the top of
   * onboardingScript.js).
   *
   * ⚠️ THE CAP IS PER SENTENCE, NOT PER LINE. A bubble may say four short
   * things. What it may not do is say one thing across a chain of clauses, which
   * is the shape every line here was rewritten out of.
   *
   * Quotes are stripped first: the three example prompts in "How do I use it?"
   * are things the OWNER would type, quoted verbatim, and holding a quotation to
   * Blot's own reading level would be editing someone else's words.
   */
  const sentencesIn = (line) =>
    line
      .replace(/[“”][^“”]*[”“]/g, "quote")
      .split(/(?<=[.?!])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

  it("says one thing per sentence, in about a dozen words or fewer", () => {
    for (const line of everything) {
      for (const sentence of sentencesIn(line)) {
        const words = sentence.split(/\s+/).length;
        expect(words, `${words} words: ${sentence}`).toBeLessThanOrEqual(16);
      }
    }
  });

  /**
   * ⚠️ A COMMA DOING A CONJUNCTION'S JOB IS THE EXACT SHAPE THAT WAS REMOVED.
   * "It researches your market, works out who to target and what to spend,
   * writes the copy" is three sentences wearing one coat. Two commas in a
   * sentence is where that starts, so that is where the line is drawn.
   */
  it("never stacks more than two commas into one sentence", () => {
    for (const line of everything) {
      for (const sentence of sentencesIn(line)) {
        const commas = (sentence.match(/,/g) || []).length;
        expect(commas, `${commas} commas: ${sentence}`).toBeLessThanOrEqual(2);
      }
    }
  });
});

/**
 * ⚠️ AN APOLOGY FOR WORK WE CHOSE NOT TO DO IS A LIE, and this one shipped to
 * every visitor. `brandOnly` says "I could not open your landing page". With the
 * landing switch off nothing writes an audit, so `event.audit` is false for
 * everybody and readyLine fell straight through to it — Blot confessing to
 * failing at a job it never started, at the moment the flow asks for trust.
 */
describe("the ready line with landing pages switched off", () => {
  const readyEvent = { t: EVENT.ANALYSIS_READY, brand: true, audit: false };

  it("does not apologise for a page it never tried to read", () => {
    const said = text(buildConversation([...confirmed, ...allAnswers, readyEvent]));
    expect(said).not.toMatch(/landing page/i);
    expect(said).toContain(SCRIPT.ready.brandNoPage);
  });

  it("points only at what is actually in the panel", () => {
    expect(SCRIPT.ready.review).not.toMatch(/your page/i);
  });

  /**
   * The failure case still has to work: no brand and no audit means the read
   * genuinely produced nothing, and that is what SCRIPT.failed is for.
   */
  it("still says so plainly when the brand read genuinely failed", () => {
    const dead = { t: EVENT.ANALYSIS_READY, brand: false, audit: false };
    const said = text(buildConversation([...confirmed, ...allAnswers, dead]));
    expect(said).toContain(SCRIPT.failed[0]);
  });
});
