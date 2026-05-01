/**
 * v5 Phase F — Branch barrel + ordered list per master §10 evaluation order.
 *
 * Master §10 ordering:
 *   1-3 sequential : input_drift > observability_failure > delivery_failure
 *   4-8 parallel   : hook | click | lp | atc | checkout (no upstream-suppresses-downstream)
 *   9-10 last      : scale_signal, kill_signal
 *   11             : conflict (computed by findConflicts after 4-10)
 */

import * as inputDrift from "./inputDrift";
import * as observabilityFailure from "./observabilityFailure";
import * as deliveryFailure from "./deliveryFailure";
import * as hookFailure from "./hookFailure";
import * as clickFailure from "./clickFailure";
import * as lpFailure from "./lpFailure";
import * as atcFailure from "./atcFailure";
import * as checkoutFriction from "./checkoutFriction";
import * as scaleSignal from "./scaleSignal";
import * as killSignal from "./killSignal";

export const SEQUENTIAL_BRANCHES = [inputDrift, observabilityFailure, deliveryFailure];
export const PARALLEL_BRANCHES   = [hookFailure, clickFailure, lpFailure, atcFailure, checkoutFriction];
export const LATE_BRANCHES       = [scaleSignal, killSignal];

export {
  inputDrift, observabilityFailure, deliveryFailure,
  hookFailure, clickFailure, lpFailure, atcFailure, checkoutFriction,
  scaleSignal, killSignal,
};
