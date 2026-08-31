"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EVENT,
  buildConversation,
  needsWaiting,
  nextSurveyQuestion,
  surveyAnswers,
} from "@/lib/onboarding/leadScript";
import { SURVEY_QUESTIONS } from "@/content/onboardingScript";
import Transcript from "./Transcript/Transcript";
import SurveyWizardCard from "./cards/SurveyWizardCard";
import QuestionsCard from "./cards/QuestionsCard";
import FinishSignupCard from "./cards/FinishSignupCard";

/**
 * The right-hand column: renders what leadScript decided, and writes what the
 * visitor did.
 *
 * ⚠️ THE REDUCER DECIDES, THIS COMPONENT WRITES. Nothing in leadScript.js
 * touches the network or the clock, so every branch is testable without a
 * browser. In exchange, this file is the only place events are appended, which
 * is what keeps "what Blot says" and "what we store" from drifting apart.
 *
 * ⚠️ THE ANALYSIS EVENT IS DRIVEN BY THE ROW, NOT BY THE STREAM. `lead.stage`
 * going to "done" is the trigger, not the NDJSON connection closing. Someone who
 * reloads while the analysis is running has no stream to hear finish, and
 * someone whose browser dropped the connection would otherwise never see the
 * conversation end. The row is the thing that is true in both cases.
 */
export default function Conversation({ lead, patchLead, onFinishSignup }) {
  const [busy, setBusy] = useState(false);
  const transcript = useMemo(() => (Array.isArray(lead?.transcript) ? lead.transcript : []), [lead?.transcript]);

  /**
   * ⚠️ MEMOISED ON THE CONTENT, NOT THE REFERENCE. SWR hands back a fresh array
   * on every revalidation, and the transcript feeds Transcript's reveal timer —
   * a new array identity each render restarts that timer and the typing beat
   * never completes. The list is a handful of small objects, so stringifying it
   * is cheaper than the bug.
   */
  const key = JSON.stringify(transcript);
  const { messages, card } = useMemo(() => buildConversation(transcript), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * ⚠️ `busy` IS NOT SET FOR AN ANSWER, AND THAT IS THE FIX FOR "I CANNOT CLICK
   * THE NEXT QUESTION YET". patchLead is OPTIMISTIC — it writes the new
   * transcript into SWR's cache before the request leaves — so the next question
   * is already on screen and already correct while the PATCH is in flight.
   * Disabling it for the round trip meant a visitor stared at a live-looking
   * card that ignored their clicks for as long as the network took, three times
   * in a row, on a survey that takes thirty seconds.
   *
   * ⚠️ DOUBLE-ANSWERING IS PREVENTED BY THE TRANSCRIPT, NOT BY THE FLAG. Which
   * question comes next is derived from what has been answered, so the moment
   * the optimistic write lands that question is no longer the one being asked.
   * A second click has nothing to submit to.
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
     * ⚠️ NOT BEFORE THE SURVEY IS DONE. The analysis usually lands mid-survey,
     * and announcing it there would talk over a question the visitor is halfway
     * through answering.
     *
     * ⚠️ IT USED TO WAIT FOR THE INTEGRATIONS CARD, AND THAT WOULD NOW DEADLOCK.
     * The integrations card is offered by pickCard only AFTER this event exists,
     * so waiting on it would mean each is waiting for the other and the
     * conversation stops dead at the questions card.
     */
    const reachedIt = nextSurveyQuestion(transcript) === null;
    if (!finished || already || !reachedIt || autoRef.current.ready) return;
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

  return (
    <Transcript messages={messages}>
      {card?.type === "survey" && (
        <SurveyWizardCard
          question={card.question}
          index={SURVEY_QUESTIONS.findIndex((q) => q.key === card.question.key)}
          total={SURVEY_QUESTIONS.length}
          onAnswer={handleAnswer}
        />
      )}

      {card?.type === "questions" && (
        <QuestionsCard
          items={card.items}
          onAsk={(id) => append({ t: EVENT.QUESTION, id })}
        />
      )}

      {card?.type === "finish" && (
        <FinishSignupCard
          lockedCount={lead?.audit?.locked_findings || 0}
          onFinish={onFinishSignup}
          busy={busy}
        />
      )}
    </Transcript>
  );
}
