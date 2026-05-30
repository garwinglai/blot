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

export const MODE_LABELS = {
  plan: "Planning",
  analyze: "Analyzing",
  converse: null,
  build: "Building ads",
};

export const MODE_COLORS = {
  plan: "text-cream/60",
  analyze: "text-apricot/80",
  converse: null,
  build: "text-plum/70",
};
