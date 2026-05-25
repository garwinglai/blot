/**
 * Deterministic state helpers for the unified Blot agent.
 *
 * All functions here are pure: same input → same output, no side effects.
 * This makes the intake state machine testable in isolation and removes
 * implicit "model decides what's next" logic that's hard to debug.
 */

export {
  INTAKE_FIELDS,
  REQUIRED_FIELDS,
  ALL_FIELDS,
  fieldLabel,
  cardForField,
  fieldForCard,
  isFieldFilled,
} from "./fields";

export {
  advanceWorkingDraft,
  resetDetourCount,
  incrementDetourCount,
} from "./advanceWorkingDraft";

export {
  nextRequiredField,
  nextIntakeCard,
  isIntakeComplete,
  missingRequiredFields,
  cardForNextField,
  cardForNextIntakeCard,
} from "./nextRequiredField";

export {
  composePrefilled,
  tagPrefilledFields,
  untagPrefilledFields,
  mergeAssetMentions,
  normalizeAssetMentions,
} from "./composePrefilled";

export { persistAssetMentions } from "./persistAssetMentions";
