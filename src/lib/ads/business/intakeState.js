/**
 * Intake state helpers for the 5-question conversational intake flow.
 * Stored in conversations.metadata.intake_state.
 */

export const INTAKE_QUESTIONS = ["goal", "budget", "products", "landing_page", "margin"];

/** Create a fresh intake state object. */
export function createInitialIntakeState() {
  return { status: "active", answers: {}, decisions: null };
}

/** Get the next unanswered question key, or null if all answered. */
export function getNextUnansweredQuestion(intakeState) {
  if (!intakeState?.answers) return INTAKE_QUESTIONS[0];
  for (const q of INTAKE_QUESTIONS) {
    if (!intakeState.answers[q]?.answered_at) return q;
  }
  return null;
}

/** Check if all intake questions have been answered. */
export function isIntakeComplete(intakeState) {
  return getNextUnansweredQuestion(intakeState) === null;
}

/** Update a single answer in the intake state. Returns a new object. */
export function updateIntakeAnswer(intakeState, questionKey, answerData) {
  const base = intakeState || createInitialIntakeState();
  return {
    ...base,
    status: "active",
    answers: {
      ...base.answers,
      [questionKey]: { ...answerData, answered_at: new Date().toISOString() },
    },
  };
}

/** Mark intake as complete with computed decisions. Returns a new object. */
export function markIntakeComplete(intakeState, decisions) {
  return { ...intakeState, status: "complete", decisions };
}
