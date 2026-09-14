export { runPlanEval } from "./runPlanEval";

import { runPlanEval } from "./runPlanEval";

/**
 * Map runner names → invoker fn. CLI uses this for --runner filtering.
 */
export const RUNNERS = {
  plan: runPlanEval,
};
