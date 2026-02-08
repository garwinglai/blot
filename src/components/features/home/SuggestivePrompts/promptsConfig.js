/**
 * Static config for suggestive prompts by category.
 * Used by SuggestivePrompts on home page idle state.
 */

export const PROMPT_CATEGORIES = [
  {
    id: "create",
    label: "Create",
    icon: "PencilSquareIcon",
    prompts: [
      "Write ad copy for a product launch",
      "Generate a social media caption",
      "Create a headline for my campaign",
      "Draft email subject lines",
    ],
  },
  {
    id: "learn",
    label: "Learn",
    icon: "AcademicCapIcon",
    prompts: [
      "What is ROAS and how do I improve it?",
      "Explain Meta ad objectives",
      "Best practices for ad creative",
      "How does audience targeting work?",
    ],
  },
  {
    id: "campaigns",
    label: "Campaigns",
    icon: "MegaphoneIcon",
    prompts: [
      "Create a new Meta campaign",
      "Duplicate one of my campaigns",
      "Summarize my campaign performance",
      "Push a draft campaign live",
    ],
  },
  {
    id: "images",
    label: "Images",
    icon: "PhotoIcon",
    prompts: [
      "Generate an ad creative for my brand",
      "Create a product photo",
      "Design a social media post",
      "Make a lifestyle photo for my product",
    ],
  },
  {
    id: "blot",
    label: "Blot's choice",
    icon: "SparklesIcon",
    prompts: [
      "Generate an ad using my brand kit",
      "What should I improve in my ads?",
      "Help me plan my next campaign",
    ],
  },
];
