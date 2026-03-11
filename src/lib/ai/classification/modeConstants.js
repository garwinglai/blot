/**
 * Unified Blot mode constants.
 * Single agent identity — modes are internal routing, not user-facing agents.
 */

export const MODES = {
  PLAN: "plan",
  ANALYZE: "analyze",
  EXECUTE: "execute",
  CONVERSE: "converse",
};

export const MODE_LABELS = {
  plan: "Planning",
  analyze: "Analyzing",
  execute: "Setting up",
  converse: null,
};

export const MODE_COLORS = {
  plan: "text-paper/60",
  analyze: "text-apricot/80",
  execute: "text-plum/60",
  converse: null,
};
