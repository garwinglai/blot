export { runAnalyzerEval } from "./runAnalyzerEval";
export { runPlanEval } from "./runPlanEval";

import { runAnalyzerEval } from "./runAnalyzerEval";
import { runPlanEval } from "./runPlanEval";

/**
 * Map runner names → invoker fn. CLI uses this for --runner filtering.
 */
export const RUNNERS = {
  analyzer: runAnalyzerEval,
  plan: runPlanEval,
};
