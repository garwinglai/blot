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
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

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

/**
 * ⚠️ THE PAGE HALF HAS TO BE ASKED ABOUT BEFORE IT IS MISSED. `brandOnly` says
 * "I could not open your landing page", which is an apology, and with the
 * landing switch off nothing ever writes an audit — so every visitor fell
 * through to it and was told Blot failed at a job it never started. The two
 * "half is missing" lines only mean anything when there were two halves. See
 * landingPageEnabled.js and SCRIPT.ready.brandNoPage.
 */
function readyLine(event) {
  if (!LANDING_PAGE_ENABLED) return event.brand ? SCRIPT.ready.brandNoPage : null;
  if (event.brand && event.audit) return SCRIPT.ready.both;
  if (event.brand) return SCRIPT.ready.brandOnly;
  if (event.audit) return SCRIPT.ready.pageOnly;
  return null;
}

/**
 * @param {Array} transcript  onboarding_leads.transcript, in order
 * @returns {{messages: Array<{id,from,text}>, cards: Array<Object>}}
 */
export function buildConversation(transcript = []) {
  const messages = [];
  /**
   * ⚠️ `turn` IS WHAT LETS THE TRANSCRIPT SHOW WHERE ONE ANSWER ENDS AND THE
   * NEXT BEGINS. Every event here produces a RUN of messages — an answer is
   * three or four separate bubbles so it arrives a beat at a time — and with
   * nothing marking the seams, four short paragraphs from two different answers
   * read as one long one. Stamping each message with the event that produced it
   * lets Transcript put Blot's mark on the first line of each run. It is
   * derived, never stored: the row holds events, not messages.
   */
  let turn = -1;
  const blot = (id, text, extra = {}) =>
    text && messages.push({ id, from: "blot", text, turn, ...extra });
  const you = (id, text) => text && messages.push({ id, from: "you", text, turn });

  // Before they confirm the site there is no conversation — the confirm card is
  // its own centered screen, not a message in a transcript.
  if (!has(transcript, EVENT.SITE_CONFIRMED)) return { messages, cards: [] };

  SCRIPT.confirmed.forEach((text, i) => blot(`confirmed-${i}`, text));

  let answered = 0;

  transcript.forEach((event, index) => {
    turn = index;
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
        // ⚠️ FLATTENED, BECAUSE AN ANSWER IS A LIST OF MESSAGES NOW. Each entry
        // becomes its own bubble so a long answer arrives a beat at a time
        // instead of as one paragraph. `concat` rather than a map so a plain
        // string still works — old shapes and new both replay from SCRIPT at
        // render time, and nothing about an answer is stored on the row.
        /**
         * ⚠️ AN ENTRY IS EITHER A SENTENCE OR A SENTENCE WITH A LIST UNDER IT.
         * The answers used to be four paragraphs of prose each, which is the
         * shape people skim past — owner's call 2026-09-10: a line or two, then
         * bullets. `bullets` rides along on the message rather than being
         * encoded into the text, so nothing has to parse a string back into a
         * list at render time. A plain string still works.
         */
        [].concat(item.a).forEach((entry, i) => {
          const text = typeof entry === "string" ? entry : entry?.text;
          const bullets = typeof entry === "string" ? null : entry?.bullets;
          blot(`a-${item.id}-${i}`, text, bullets?.length ? { bullets } : {});
        });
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
        /**
         * ⚠️ SAID ONLY WHEN THE SURVEY WAS STILL OPEN AT THIS POINT IN THE
         * TRANSCRIPT, which `answered` is the record of — the walk has already
         * passed every answer that came before this event. Without the line, a
         * visitor who ignored the questions gets "have a look on the left" over
         * a question card that still looks compulsory and a signup button that
         * appears to be jumping the queue. Neither is true and neither is
         * obvious, so it is said.
         *
         * It stays on screen after they answer, like the waiting line does. It
         * was true when it was said, and the transcript is a record rather than
         * a status display.
         */
        if (answered < SURVEY_QUESTIONS.length) {
          blot(`ready-survey-${index}`, SCRIPT.ready.surveyOpen);
        }
        break;
      }

      default:
        break;
    }
  });

  return { messages, cards: pickCards(transcript) };
}

/**
 * What the visitor can do next, top to bottom, always at the end of the
 * transcript.
 *
 * ⚠️ IT IS A LIST BECAUSE THERE IS EXACTLY ONE MOMENT WHERE TWO THINGS ARE TRUE
 * AT ONCE, AND RETURNING ONE CARD MADE THAT MOMENT A DEAD END. The survey used
 * to win outright, so a visitor who did not want to answer three questions never
 * saw the read land and never got a door — the analysis finished behind a
 * question card that was waiting for them, forever. The questions are useful,
 * not compulsory, and the flow now says so by leaving them open with the door
 * underneath rather than by closing them.
 *
 * Order of checks is the order of the flow, and each is a question about the
 * transcript rather than about a stored step — so an event list assembled in any
 * order still resolves to the right cards.
 */
function pickCards(transcript) {
  const cards = [];
  const question = nextSurveyQuestion(transcript);
  if (question) cards.push({ type: "survey", question });

  /**
   * ⚠️ NOT UNDER A LIVE SURVEY. Two things to answer is not a conversation, it
   * is a form. While a survey question is open, that question is the only card.
   */
  const ready = has(transcript, EVENT.ANALYSIS_READY);

  // Nothing but the survey while the read is still running: two things to
  // answer at once is a form, not a conversation.
  if (question && !ready) return cards;

  /**
   * ⚠️ THE QUESTIONS OUTLIVE THE READ NOW, AND THAT IS A CORRECTION. They used
   * to be offered only while the analysis was still running, so the moment it
   * landed the card vanished mid-browse and was replaced by the signup button.
   * Somebody two questions in, reading the answer to the second, watched the
   * third disappear from under their cursor — the flow taking the thing they
   * were using away as a reward for waiting. Reported as a bug, and it was one.
   *
   * ⚠️ SCRIPT.ready.surveyOpen ALREADY SAYS THEY ARE NOT A GATE, so leaving them
   * open beside the door does not read as another step to clear. The door goes
   * underneath, which is the same arrangement the survey already had.
   */
  if (!question) {
    const asked = new Set(
      transcript.filter((e) => e?.t === EVENT.QUESTION).map((e) => e.id),
    );
    const items = SCRIPT.questions.items.filter((q) => !asked.has(q.id));
    if (items.length) cards.push({ type: "questions", items });
  }

  /**
   * ⚠️ NOTHING IS ASKED OF THEM WHILE THE ANALYSIS RUNS. The integrations card
   * used to sit here, so a visitor was handed a Connect-your-Meta-account
   * request roughly forty seconds before Blot had shown them anything — the ask
   * arrived before the proof. Until the read lands, the questions are the only
   * card. See EVENT.INTEGRATIONS for why the connect card went entirely.
   */
  if (!ready) return cards;

  // The read is in and on screen, so the door goes at the bottom.
  cards.push({ type: "finish" });
  return cards;
}
