/**
 * Suggestive prompt cards shown on home page idle state.
 * `text` (+ optional `suffix`) is what gets sent to chat on click and doubles
 * as the card title. `description` explains what the prompt does.
 */

export const SUGGESTIVE_PROMPTS = [
  {
    text: "How do I use Blot?",
    description: "A quick tour of what Blot can do",
  },
  {
    text: "Research my competitors",
    description: "Their ads, plus Facebook and Instagram posts",
    suffix: " selling: ",
  },
  {
    text: "Generate an ad",
    description: "From a product, or copy a competitor's ad or post",
    suffix: " @",
  },
  {
    text: "Analyze a previous campaign",
    description: "See how a past Meta campaign performed",
  },
  {
    text: "Generate a campaign plan",
    description: "Strategy, budget, audience, and creative",
  },
];
