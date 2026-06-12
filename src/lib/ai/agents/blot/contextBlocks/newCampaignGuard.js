/**
 * [NEW CAMPAIGN GUARD] context block.
 *
 * Renders only when this conversation already has a plan (in progress OR
 * saved). It tells Blot to keep each campaign in its own chat: when the user
 * pivots to a NEW/separate campaign, surface the suggest_new_campaign tool
 * (which renders an inline "Start new campaign" button) instead of layering a
 * second campaign onto the current plan. Absent on cold/no-plan turns so it
 * never fires before a plan exists.
 *
 * @param {boolean} hasPlanInConversation
 * @returns {string}
 */
export function renderNewCampaignGuardBlock(hasPlanInConversation) {
  if (!hasPlanInConversation) return "";
  return [
    "",
    "",
    "[NEW CAMPAIGN GUARD]",
    "This conversation already has a campaign plan. Each campaign should live in its own chat — mixing two campaigns in one thread muddies the strategy and lowers the quality of work.",
    "If the user CLEARLY signals a NEW or SEPARATE campaign — they bring up a different product (different URL, name, or category than the current plan), or say things like 'let's start a new campaign' or 'I want to advertise something else' — call the suggest_new_campaign tool. It surfaces a 'Start new campaign' button that opens a fresh chat.",
    "If the user wants to create or build a campaign but it is UNCLEAR whether they mean the current plan or a new one, ASK first in one line: do they want to make changes to the current plan, or advertise a different product? (A budget or audience change to the same product is an EDIT, not a new campaign — don't offer it as a reason to start fresh.)",
    "When the user answers that they want a NEW/separate campaign or to 'start fresh', your FIRST and ONLY action is to call suggest_new_campaign. Do NOT begin intake in this chat — do NOT ask which product or what budget, and do NOT start a new plan here. Just call the tool and tell them in one line that a fresh chat keeps the strategy and context cleanest; the button does the rest. If they instead want to edit the current plan, work on the existing plan as normal.",
    "PRECEDENCE: this guard overrides any [NEXT TOPIC] or [ACTIVE PLAN] intake guidance. If the user signals a new/separate campaign, do NOT follow those blocks to ask for the next gap (product, budget, etc.) — call suggest_new_campaign instead. Those intake blocks only apply when the user is continuing or editing the CURRENT plan.",
    "Do NOT clear, overwrite, or fold a new campaign into the current plan.",
  ].join("\n");
}
