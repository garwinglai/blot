/**
 * The done-for-you offer: we run the customer's campaigns for them. Shown as the
 * third pricing card on the landing page and as a card in Settings > Billing,
 * both opening the same request form.
 *
 * ⚠️ "STARTING AT" IS LOAD-BEARING. $300 is the entry price, and the real price
 * is set per customer once we have talked to them. Do not drop the words.
 *
 * Not a Stripe plan. Nothing here is bought at checkout; a request emails
 * team@blot.dev and saves a row in done_for_you_requests.
 */
export const DONE_FOR_YOU = {
  label: "Done for you",
  priceFromUsd: 300,
  pitch: "Everything done for you",
  features: [
    "We plan your campaigns and strategy",
    "We make your ads and keep them fresh",
    "We watch results every day",
    "We send you clear reports",
    "You approve before anything goes live",
  ],
  // A small ask: a call, not a commitment. The form collects the details and we
  // email back to set a time, so the label never says "book".
  cta: "Get a free 15 min call",
  form: {
    title: "Get a free 15 min call",
    sub: "Tell us about your business and we will email you to set a time.",
    fields: {
      name: "Your name",
      email: "Business email",
      businessName: "Business name",
      website: "Website",
      acquisitionSource: "How did you hear about Blot?",
      acquisitionSourceOther: "Where did you hear about us?",
      adsManagedBy: "Who runs your ads today?",
      monthlyAdBudget: "Monthly ad budget",
    },
    submit: "Send",
    submitting: "Sending...",
    doneTitle: "Got it",
    doneBody: "Thanks. We will email you soon to set up the call.",
  },
};
