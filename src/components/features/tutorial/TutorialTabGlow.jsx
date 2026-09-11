"use client";

import { useTutorial } from "@/contexts/TutorialContext";

/**
 * The ring that says "click this tab next", inside a panel.
 *
 * ⚠️ TutorialGlow COULD NOT DO THIS, AND THE REASON IS THE WHOLE POINT. That one
 * matches on FEATURE ids, and the Creatives step spans three tabs across only two
 * features: My creatives and Ad templates are both `assets`. Reusing it would
 * have lit two tabs at once and then kept lighting the first one after it was
 * done. Tabs need the TASK id, which is what the tutorial actually ticks.
 *
 * ⚠️ ONE TAB AT A TIME, AND IT IS THE FIRST UNFINISHED ONE. The rows in the chat
 * are an ordered list and the debrief on each names the next, so the panel has to
 * agree with that order or the two halves of the same instruction disagree. All
 * three lit would say as much as none lit, which is the rule TutorialGlow already
 * states for the rail.
 *
 * ⚠️ IT PAINTS ONLY WHILE ITS OWN STEP IS CURRENT. `stepId` gates it, so a
 * finished walkthrough and an owner who came back to Creatives a month later get
 * no ring on a tab they have already used.
 */

/**
 * The tab ids of the Creatives step, in the order the walkthrough asks for them.
 * These are the `parts` of that step, prefixed to make the done keys.
 */
const CREATIVES_ORDER = ["mine", "templates", "competitors"];

export default function TutorialTabGlow({ tab }) {
  const { active, stepId, progress } = useTutorial();
  if (!active || stepId !== "creatives") return null;

  const next = CREATIVES_ORDER.find((id) => !progress?.done?.[`creatives_${id}`]);
  if (!next || next !== tab) return null;

  return <span className="tutorial-glow-ring" aria-hidden="true" />;
}
