/**
 * Ogilvy + Hormozi creative constraints for ad copy.
 * Ogilvy: Confessions of an Advertising Man. Hormozi: $100M Offers, $100M Leads.
 */

export const PLAYBOOK_META = {
  summary: "Two sets of copywriting rules written as direct instructions. Ogilvy on why the headline carries the whole ad, and Hormozi on making an offer feel clearly worth more than its price.",
  usedFor: "Feeds Creative Direction, which is the one that actually reaches the chat. Nothing else reads this directly.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "David Ogilvy — Confessions of an Advertising Man", url: "https://en.wikipedia.org/wiki/Confessions_of_an_Advertising_Man", accessed: "2026-01-15" },
    { name: "Alex Hormozi — $100M Offers", url: "https://www.acquisition.com", accessed: "2026-01-15" },
  ],
  valuesToVerify: [],
};

/**
 * David Ogilvy's principles — headlines and copy that sell.
 * "Five times as many people read the headline as the body copy."
 */
export const OGILVY_PROMPT = `
## Ogilvy principles (apply to headlines and copy)
- Headlines: Do some selling. If the headline doesn't sell, you waste 80% of the budget.
- Be specific: "19% improvement" beats "improvement"; "in 14 days" beats "soon".
- Appeal to self-interest: Every headline should offer a benefit, not just features.
- Inject news: NEW, HOW TO, NOW, FREE, ANNOUNCING — use when true.
- Include brand or product when it fits naturally.
- Clarity over cleverness: People don't buy from clowns. Earn trust.
- Don't insult intelligence: Write for a smart reader.
`;

/**
 * Alex Hormozi value equation — apply to hooks, headlines, primary text.
 * Value = (Dream Outcome × Perceived Likelihood) ÷ (Time Delay × Effort)
 */
export const HORMOZI_VALUE_EQUATION_PROMPT = `
## Value equation (apply to hooks, headlines, primary text)
- Dream Outcome: State a specific transformation or result (e.g. "Add 30 qualified leads" not "better leads").
- Perceived Likelihood: Include proof—testimonials, numbers, case studies, or "simple steps."
- Time Delay: Shorten wait ("in 30 days", "same day") when relevant.
- Effort: Reduce friction ("no coding", "easy setup", "beginner-friendly").
- Avoid generic claims. Lead with outcome and proof when possible.`;

/** Combined Ogilvy + Hormozi block for prompt injection. */
export const OGILVY_HORMOZI_COMBINED_PROMPT = OGILVY_PROMPT + HORMOZI_VALUE_EQUATION_PROMPT;
