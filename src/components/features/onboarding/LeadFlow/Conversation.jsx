"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EVENT,
  buildConversation,
  needsWaiting,
  surveyAnswers,
} from "@/lib/onboarding/leadScript";
import { SURVEY_QUESTIONS } from "@/content/onboardingScript";
import Transcript from "./Transcript/Transcript";
import SurveyWizardCard from "./cards/SurveyWizardCard";
import QuestionsCard from "./cards/QuestionsCard";
import FinishSignupCard from "./cards/FinishSignupCard";
import { isSpeedOnly } from "@/lib/onboarding/leadAuditShape";

/**
 * The right-hand column: renders what leadScript decided, and writes what the
 * visitor did.
 *
 * ⚠️ The reducer decides, this component writes. Nothing in leadScript.js
 * touches the network or the clock, so every branch is testable without a
 * browser. This file is the only place events are appended, which keeps "what
 * Blot says" and "what we store" from drifting apart.
 *
 * ⚠️ The analysis event is driven by the row, not by the stream: `lead.stage`
 * going to "done" is the trigger, not the NDJSON connection closing. Someone
 * who reloads mid-analysis has no stream to hear finish, and a dropped
 * connection would otherwise never show the conversation end.
 */
export default function Conversation({ lead, patchLead, onFinishSignup }) {
  const [busy, setBusy] = useState(false);
  const transcript = useMemo(() => (Array.isArray(lead?.transcript) ? lead.transcript : []), [lead?.transcript]);

  /**
   * ⚠️ Memoised on the content, not the reference. SWR hands back a fresh array
   * on every revalidation, and the transcript feeds Transcript's reveal timer —
   * a new array identity each render restarts that timer and the typing beat
   * never completes. The list is a handful of small objects, so stringifying it
   * is cheaper than the bug.
   */
  const key = JSON.stringify(transcript);
  const { messages, cards } = useMemo(() => buildConversation(transcript), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * ⚠️ `busy` is not set for an answer: patchLead is optimistic, writing the
   * new transcript into SWR's cache before the request leaves, so the next
   * question is already on screen and correct while the PATCH is in flight.
   * Setting it here would freeze each card in the survey for a round trip.
   *
   * ⚠️ Double-answering is prevented by the transcript, not by the flag: which
   * question comes next is derived from what has been answered, so the moment
   * the optimistic write lands that question is no longer the one being asked.
   *
   * `blocking` stays for the cards where a failed write actually costs
   * something, which today is the door out of the flow.
   */
  const append = useCallback(async (event, extra = {}, { blocking = false } = {}) => {
    if (blocking) setBusy(true);
    await patchLead({ transcript: [...transcript, event], ...extra });
    if (blocking) setBusy(false);
  }, [patchLead, transcript]);

  // Both auto-appends are guarded by a ref as well as by the transcript, because
  // the optimistic write takes a tick to come back and a re-render inside that
  // window would append the same event twice.
  const autoRef = useRef({ waiting: false, ready: false });

  useEffect(() => {
    if (!needsWaiting(transcript) || autoRef.current.waiting) return;
    autoRef.current.waiting = true;
    append({ t: EVENT.WAITING });
  }, [transcript, append]);

  useEffect(() => {
    const finished = lead?.stage === "done";
    const already = transcript.some((e) => e?.t === EVENT.ANALYSIS_READY);
    /**
     * ⚠️ Unconditional: it does not wait for the survey to finish. Talking over
     * a question the visitor is mid-answer is handled where it belongs —
     * leadScript keeps the question card open underneath the ready lines and
     * adds a sentence saying the questions are still there and are not a gate.
     */
    if (!finished || already || autoRef.current.ready) return;
    autoRef.current.ready = true;
    append({ t: EVENT.ANALYSIS_READY, brand: Boolean(lead.brand), audit: Boolean(lead.audit) });
  }, [lead?.stage, lead?.brand, lead?.audit, transcript, append]);

  const handleAnswer = ({ q, v, other }) => {
    const event = { t: EVENT.SURVEY_ANSWER, q, v, ...(other ? { other } : {}) };
    // The answers are written to their own column as well as to the transcript.
    // The claim hands `survey` straight to the existing surveyColumns writer, and
    // re-deriving it there from an event list would be a second definition of
    // what an answer is.
    append(event, { survey: surveyAnswers([...transcript, event]) });
  };

  /**
   * ⚠️ A list, in the order the reducer put them in. Usually one card; the
   * exception is a read that landed while the survey was still open, where the
   * question stays put and the door goes underneath it. Keyed by type because
   * there is never a second survey card beside the first.
   */
  const render = (card) => {
    if (card.type === "survey") {
      return (
        <SurveyWizardCard
          key="survey"
          question={card.question}
          index={SURVEY_QUESTIONS.findIndex((q) => q.key === card.question.key)}
          total={SURVEY_QUESTIONS.length}
          onAnswer={handleAnswer}
        />
      );
    }
    if (card.type === "questions") {
      return (
        <QuestionsCard
          key="questions"
          items={card.items}
          onAsk={(id) => append({ t: EVENT.QUESTION, id })}
        />
      );
    }
    return (
      <FinishSignupCard
        key="finish"
        lockedCount={lead?.audit?.locked_findings || 0}
        // Whether the page was read or only measured. Same question the panel's
        // wall asks, same answer, so the two cards cannot tell different stories
        // about what is behind the button.
        read={!isSpeedOnly(lead?.audit)}
        onFinish={onFinishSignup}
        busy={busy}
      />
    );
  };

  /* `gap-2` on top of each card's own `mt-2`: the offset from the last message
     belongs to the card, the space BETWEEN two stacked cards belongs to the
     stack. Eight pixels reads as one control with a stray button under it. */
  return (
    <Transcript messages={messages}>
      <div className="flex flex-col gap-2">{cards.map(render)}</div>
    </Transcript>
  );
}
