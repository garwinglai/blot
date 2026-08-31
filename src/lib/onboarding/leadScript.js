/**
 * The onboarding conversation, as a pure function of what has happened.
 *
 * ⚠️ THIS IS THE BRAIN OF /start, AND IT IS NOT A MODEL. There is no chat box on
 * the public page, so nothing here has to interpret anything — every input is a
 * tap on a card, and the whole conversation is a walk over an event list. Which
 * makes it exhaustively testable, instant to render, and impossible to talk into
 * saying something we did not write.
 *
 * ⚠️ PURE. No React, no fetch, no clock, no randomness. Given the same
 * transcript it returns the same conversation, which is what makes resume exact:
 * someone who reloads at the integrations card gets back the identical screen
 * rather than an approximation of it.
 *
 * ⚠️ IT READS THE TRANSCRIPT, NEVER LIVE STATE. "The analysis finished" is an
 * EVENT in the list, not a flag passed in. That distinction is load-bearing: a
 * flag would make the waiting message disappear the moment the analysis landed,
 * deleting a line the visitor had already read. The transcript is a record of
 * what happened, so what happened stays on screen.
 *
 * Side effects (start the analysis, open a modal, begin OAuth) are never done
 * here. The card the caller gets back names an intent; performing it is the
 * component's job.
 */

import { SCRIPT, SURVEY_QUESTIONS } from "@/content/onboardingScript";

export const EVENT = {
  SITE_CONFIRMED: "site_confirmed",
  SURVEY_ANSWER: "survey_answer",
  /**
   * ⚠️ RETIRED, AND KEPT SO THE STRING IS NEVER REUSED. The Connect Meta /
   * Connect Shopify card was removed 2026-08-31: a token needs an owner, so
   * neither button could ever connect anything before signup — both routed
   * straight to the signup form. It was a signup CTA wearing an integration
   * step's clothes, and the card's own copy had to admit it.
   *
   * Stored transcripts still carry this event. buildConversation no longer has a
   * case for it, so it falls through and replays as nothing, which is correct:
   * the step it recorded does not exist any more.
   */
  INTEGRATIONS: "integrations",
  WAITING: "waiting",
  QUESTION: "question",
  ANALYSIS_READY: "analysis_ready",
};

const has = (transcript, t) => transcript.some((e) => e?.t === t);

/** The answer labels, so an echoed reply reads as words rather than as a value. */
function labelFor(questionKey, value) {
  const question = SURVEY_QUESTIONS.find((q) => q.key === questionKey);
  return question?.options.find((o) => o.value === value)?.label || value;
}

/** The first question they have not answered, or null when all three are in. */
export function nextSurveyQuestion(transcript = []) {
  const answered = new Set(
    transcript.filter((e) => e?.t === EVENT.SURVEY_ANSWER).map((e) => e.q),
  );
  return SURVEY_QUESTIONS.find((q) => !answered.has(q.key)) || null;
}

/** Survey answers as the shape user_profiles.onboarding_state.survey already uses. */
export function surveyAnswers(transcript = []) {
  const out = {};
  for (const e of transcript) {
    if (e?.t !== EVENT.SURVEY_ANSWER) continue;
    out[e.q] = e.v;
    if (e.other) out[`${e.q}Other`] = e.other;
  }
  return out;
}

/**
 * Should the client append a `waiting` event?
 *
 * True exactly once: the survey is answered, and the analysis has not landed.
 * Asked as a question rather than derived inside buildConversation because
 * appending is a WRITE, and the reducer does not write.
 *
 * ⚠️ GATED ON THE SURVEY, NOT ON THE INTEGRATIONS CARD. The integrations card
 * moved to AFTER the analysis, so the wait is now the whole gap between the last
 * survey answer and the read landing — which is exactly the stretch where the
 * visitor has nothing to do and needs telling where to look.
 */
export function needsWaiting(transcript = []) {
  return (
    nextSurveyQuestion(transcript) === null
    && !has(transcript, EVENT.WAITING)
    && !has(transcript, EVENT.ANALYSIS_READY)
  );
}

function readyLine(event) {
  if (event.brand && event.audit) return SCRIPT.ready.both;
  if (event.brand) return SCRIPT.ready.brandOnly;
  if (event.audit) return SCRIPT.ready.pageOnly;
  return null;
}

/**
 * @param {Array} transcript  onboarding_leads.transcript, in order
 * @returns {{messages: Array<{id,from,text}>, card: Object|null}}
 */
export function buildConversation(transcript = []) {
  const messages = [];
  const blot = (id, text) => text && messages.push({ id, from: "blot", text });
  const you = (id, text) => text && messages.push({ id, from: "you", text });

  // Before they confirm the site there is no conversation — the confirm card is
  // its own centered screen, not a message in a transcript.
  if (!has(transcript, EVENT.SITE_CONFIRMED)) return { messages, card: null };

  SCRIPT.confirmed.forEach((text, i) => blot(`confirmed-${i}`, text));

  let answered = 0;

  transcript.forEach((event, index) => {
    switch (event?.t) {
      case EVENT.SURVEY_ANSWER: {
        answered += 1;
        you(`survey-${event.q}`, labelFor(event.q, event.v));
        // The handoff line belongs to the LAST answer, not to a later event, so
        // it appears the instant the third question is answered.
        if (answered === SURVEY_QUESTIONS.length) {
          SCRIPT.surveyDone.forEach((text, i) => blot(`survey-done-${i}`, text));
        }
        break;
      }

      case EVENT.WAITING:
        blot(`waiting-${index}`, SCRIPT.waiting);
        break;

      case EVENT.QUESTION: {
        const item = SCRIPT.questions.items.find((q) => q.id === event.id);
        if (!item) break;
        you(`q-${item.id}`, item.q);
        blot(`a-${item.id}`, item.a);
        break;
      }

      case EVENT.ANALYSIS_READY: {
        const line = readyLine(event);
        if (line) {
          blot(`ready-${index}`, line);
          // ⚠️ NO CONNECT PITCH ANY MORE. A line asking them to connect their
          // accounts survived the removal of the card that did it, which left
          // Blot asking for something with no way to say yes. See
          // EVENT.INTEGRATIONS.
          blot(`ready-review-${index}`, SCRIPT.ready.review);
        } else {
          // Both halves failed. Say so plainly and still offer the door — the
          // brand kit and the re-read both work from inside an account.
          SCRIPT.failed.forEach((text, i) => blot(`failed-${index}-${i}`, text));
        }
        break;
      }

      default:
        break;
    }
  });

  return { messages, card: pickCard(transcript) };
}

/**
 * What the visitor can do next. One card at a time, always at the bottom.
 *
 * Order of checks is the order of the flow, and each is a question about the
 * transcript rather than about a stored step — so an event list assembled in any
 * order still resolves to the right card.
 */
function pickCard(transcript) {
  const question = nextSurveyQuestion(transcript);
  if (question) return { type: "survey", question };

  /**
   * ⚠️ NOTHING IS ASKED OF THEM WHILE THE ANALYSIS RUNS. The integrations card
   * used to sit here, so a visitor was handed a Connect-your-Meta-account
   * request roughly forty seconds before Blot had shown them anything — the ask
   * arrived before the proof. Until the read lands the only card offered is the
   * curated questions, minus the ones already asked (a card that keeps offering
   * a question they just had answered reads as a loop).
   */
  if (!has(transcript, EVENT.ANALYSIS_READY)) {
    const asked = new Set(
      transcript.filter((e) => e?.t === EVENT.QUESTION).map((e) => e.id),
    );
    const items = SCRIPT.questions.items.filter((q) => !asked.has(q.id));
    return items.length ? { type: "questions", items } : null;
  }

  // The read is in and on screen, so the only thing left is the door. The
  // integrations card used to sit here — see EVENT.INTEGRATIONS for why it went.
  return { type: "finish" };
}
