// The three asks the hero composer cycles through. Segments rather than one
// string so the @product and #image tokens render as real mention chips without
// a regex guessing where they start and end.
//
// Three different jobs on purpose: build, analyze, create. A visitor should be
// able to read any one of them and know Blot covers their case.
export const HERO_PROMPTS = [
  [
    { text: "Generate a campaign for my product " },
    { mention: "@Cloudstep Runners" },
    { text: ", $100/day" },
  ],
  [{ text: "Analyze my Traffic | US | Coffee campaign for me" }],
  [
    { text: "Create 3 ads for me with this product image " },
    { mention: "#imageCoffee.png" },
  ],
];
