/**
 * Unified Blot mode constants.
 * Single agent identity — modes are internal routing, not user-facing agents.
 *
 * NOTE: EXECUTE mode removed. Campaign execution tools (create/push/duplicate)
 * are disabled until the full strategy pipeline is wired end-to-end.
 */

export const MODES = {
  PLAN: "plan",
  ANALYZE: "analyze",
  CONVERSE: "converse",
  BUILD: "build",
};

