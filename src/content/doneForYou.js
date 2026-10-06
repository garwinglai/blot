/**
 * The done-for-you offer: we run the customer's campaigns for them. Shown as the
 * third pricing card on the landing page and as a card in Settings > Billing,
 * both opening the same request form.
 *
 * ⚠️ "FROM" IS LOAD-BEARING. $500 is the entry price, and the real price is set
 * per customer once we have talked to them. Do not drop the word.
 *
 * Not a Stripe plan. Nothing here is bought at checkout; a request emails
 * team@blot.dev and saves a row in done_for_you_requests.
 */
export const DONE_FOR_YOU = {
  label: "Done for you",
  priceFromUsd: 500,
  pitch: "We run your ads for you",
  features: [
    "Everything in Pro, run by our team",
    "We plan, launch and manage your campaigns",
    "We make and rotate your ads",
    "You approve before anything goes live",
  ],
  cta: "Get started",
  form: {
    title: "Let us run your ads",
    sub: "Tell us about your business and we will email you.",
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
    doneBody: "Thanks. We will email you soon.",
  },
};
