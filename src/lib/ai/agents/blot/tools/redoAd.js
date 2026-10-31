/**
 * redo_ad: change an ad already on a campaign draft (step 3, one tool for two).
 *
 * ⚠️ A BUTTON PRESS IS NEVER THE ANSWER (buttonRequests.js). The Regenerate and redraw buttons send a
 * fixed sentence and the runtime forces this tool, but a forced call cannot force its arguments, so
 * on that turn a bare redraw runs `ask` whatever action came: the owner gets the first say.
 */
import { mergeTool } from "./mergeTool";
import { createAskRedrawOptionsTool } from "@/lib/ai/agents/blot/creativePhase/tools/askRedrawOptions";
import { createProposeAdRegenerationTool } from "@/lib/ai/agents/blot/creativePhase/tools/proposeAdRegeneration";
import { isButtonRedraw, isButtonBuild, isButtonWholeAd } from "@/lib/ai/agents/blot/creativePhase/tools/buttonRequests";

/** The input as it runs: a button press with no answer in it becomes the ask. Pure. */
export function onButtonPress(input = {}, userMessage = "") {
  const pressed = isButtonRedraw(userMessage) || isButtonBuild(userMessage);
  const answered = input.owner_said || input.reference_image_name || input.own_ad_image_name || input.image_direction;
  if (!pressed || answered) return input;
  return { ...input, action: "ask", ...(isButtonWholeAd(userMessage) && { whole_ad: true }) };
}

export function createRedoAdTool(ctx = {}) {
  const merged = mergeTool({
    description:
      "Change an ad on the campaign draft; nothing is written until the owner approves the card. "
      + "ask: get the one quick question to ask before remaking a picture, ask it, and stop. Use it when the ask is bare: the Regenerate or redraw button, 'try another', or building an ad that has nothing yet. "
      + "propose: remake parts of one ad (its picture with regenerate_media, any copy fields) and show them beside what it has today. Use it once they said what to change (quote it in owner_said, the shot in image_direction), dropped in an image (reference_image_name), gave their own finished ad (own_ad_image_name), or said 'you decide'. "
      + "A redo of some parts keeps the angle; 'the entire ad' is ask with whole_ad, then propose with every part and new_angle. "
      + "Answer questions about an ad in words: every propose spends their credits.",
    actions: {
      ask: { tool: createAskRedrawOptionsTool(ctx) },
      propose: { tool: createProposeAdRegenerationTool(ctx) },
    },
  });
  return { ...merged, execute: (input, options) => merged.execute(onButtonPress(input, ctx.userMessage), options) };
}
