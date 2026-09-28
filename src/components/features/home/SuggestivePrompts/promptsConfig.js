/**
 * Suggestive prompt cards shown on home page idle state.
 * `text` (+ optional `suffix`) is what gets sent to chat on click and doubles
 * as the card title. `description` explains what the prompt does.
 */

export const SUGGESTIVE_PROMPTS = [
  {
    text: "Analyze a campaign",
    description: "See how a past Meta campaign performed",
  },
  {
    text: "Create a campaign",
    description: "Strategy, budget, audience, and creative",
    // Ends in " @" so the product picker opens the moment it lands in the input.
    suffix: " for my product @",
  },
  {
    text: "Generate an ad",
    description: "From a product, or copy a competitor's ad or post",
    suffix: " for my product @",
  },
  {
    text: "Research competitors",
    description: "See the ads they're running on Meta",
    suffix: " selling: ",
  },
  {
    text: "Analyze my landing page",
    description: "Paste your URL and see what's costing you sales",
    suffix: ": ",
  },
];
