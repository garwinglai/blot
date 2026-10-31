/**
 * The choice card a tool result asks for, read off the result itself.
 *
 * ⚠️ BY SHAPE, NOT BY TOOL NAME (step 3 of the one-agent simplification, 2026-10-31). The runtime
 * used to lift a picker only when the tool had one of three names, so merging tools would have
 * silently dropped the card. A result that carries `prompt_for_choice` gets its card from whichever
 * tool returned it. Pure.
 */
export function choiceCard(parsed) {
  const type = parsed.prompt_for_choice;
  // Local-targeting address capture: the card reads the saved address itself, so only the reason rides.
  if (type === "business_address") {
    return { type, reason: parsed.reason || "I'll use this to target your ads around your location." };
  }
  // The pixel event map loads its own events and counts, and owns its own wording.
  if (type === "pixel_event_map") return { type };
  if (type === "ad_account_selection") {
    return {
      type,
      accounts: parsed.accounts || [],
      display_text: parsed.display_text || "Which ad account do you want to use?",
      // What tapping the card says back, when the asking tool supplies it.
      ...(parsed.reply_text && { reply_text: parsed.reply_text }),
    };
  }
  return {
    type,
    campaigns: parsed.campaigns || [],
    display_text: parsed.display_text || "Which campaign do you want to review?",
    // The picker only gets the first page of a long account: how many there really are, and where.
    ...(parsed.total_count != null && { total_count: parsed.total_count }),
    ...(parsed.has_more && { has_more: true }),
    ...(parsed.ad_account_id && { ad_account_id: parsed.ad_account_id }),
    ...(parsed.intent && { intent: parsed.intent }),
    ...(parsed.reply_text && { reply_text: parsed.reply_text }),
  };
}
