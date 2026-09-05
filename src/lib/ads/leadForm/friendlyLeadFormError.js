/**
 * Turn a raw Meta / internal lead-form error into a plain-language line the
 * user can act on. Meta's Graph errors are developer talk ("(#100) The
 * parameter thank_you_page[title] is required") and must never reach the user
 * verbatim. Known, user-fixable cases get a clear next step; anything else
 * routes to the bottom-left Report a bug button so it never dead-ends.
 *
 * Mirrors the tiering in ToolErrorCard.toClientMessage, scoped to form creation.
 *
 * @param {string} raw
 * @returns {string}
 */

// The "Report a bug" affordance at the foot of the left rail (FeedbackButton).
const REPORT_BUG = 'the "!" (Report a bug) button in the bottom-left';

export function friendlyLeadFormError(raw = "") {
  const e = String(raw).toLowerCase();

  // Transient — a retry usually clears it.
  if (/throttl|rate.?limit|\b429\b|too many requests/.test(e)) {
    return "Meta was busy for a moment. Give it a few seconds and save again.";
  }
  if (/timeout|timed out|took too long|network|fetch failed|econn|unreachable/.test(e)) {
    return "I couldn't reach Meta just now. Try saving the form again in a moment.";
  }

  // User-fixable — say exactly what to fix.
  if (/thank_you_page\[title\]|thank_you.*title/.test(e)) {
    return "Your thank-you message needs a title. Add one and save again.";
  }
  if (/privacy_policy|privacy.*(url|link|policy)/.test(e)) {
    return "Meta wouldn't accept that privacy policy link. Use the public web address of your privacy page (like yoursite.com/privacy).";
  }
  if (/permission|oauth|access token|(#|code )200|cannot be edited by the user|does not have/.test(e)) {
    return "I don't have permission to manage forms on your Facebook Page. Reconnect the Page in Settings and try again.";
  }
  if (/context.?card/.test(e)) {
    return "The form's intro screen needs both a headline and some intro text, or leave both blank. Update it and save again.";
  }
  if (/questions\[|invalid.*question/.test(e)) {
    return "One of the form fields wasn't accepted. Simplify your custom questions and save again.";
  }
  if (/name.*(exist|taken|duplicate)|already exists/.test(e)) {
    return "A form with that name already exists on your Facebook Page. Try launching again.";
  }

  // On us / unknown — route to Report a bug.
  return `I couldn't create the form. Tap ${REPORT_BUG} and we'll sort it out fast.`;
}
