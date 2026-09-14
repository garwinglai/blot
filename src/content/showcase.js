// The "What you can do" carousel: four roles, one app frame.
//
// The tabs are roles an agency would bill you for, not features.
//
// Each scene is `chat` + `panel`: the ask and the artifact. `who` is the proof.
//
// ⚠️ Nobody here is a named person or company. A made-up name on a commercial
// page is a fabricated testimonial. `who` claims only a role and a kind of
// business, both true of Blot's users. `face` picks that operator's headshot
// (see PersonAvatar), four different people across four scenes.
//
// Every ask is a real ask and every reply is a claim Blot can make. The numbers
// are illustrative but internally consistent: $96 for 2 sales is $48 a sale,
// and $48 against a $40 margin is the reason to pause.
//
// Two turns per scene: one ask, one answer. The panel is the payoff.
//
// ⚠️ `headline` is not rendered anywhere, so edits to it change nothing on
// screen. It is a list of authored lines, and `joinOnDesktop` flows a pair back
// into one line from md up.
/**
 * The header over the carousel.
 *
 * `panelLabels` puts "You work" and "Blot works" on the frame's two halves.
 */
export const SHOWCASE_HEADER = {
  // The reader's own question. "What can you do with Blot", not "what can Blot
  // do": the tabs below name roles you direct.
  //
  // ⚠️ Two lines on a phone, one from md. It needs ~324px against the 312px a
  // 360px screen has, so the break is authored before the prepositional phrase.
  title: ["What can you do", "with Blot?"],

  // No subhead. If prose returns to this slot it must be plain text, not
  // control-shaped, or the band reads as two tab rows.
  panelLabels: {
    panel: { label: "You work", note: "Blot guides" },
    chat: { label: "Blot works", note: "You guide" },
  },
};

export const SHOWCASE_SCENES = [
  // ⚠️ Scene order sets the default tab. The strategist leads because planning
  // the campaign is the job a reader is least sure they can do themselves.
  //
  // `tab` is always the whole role. Never shorten to one word: "Strategist" and
  // "Analyst" say you are hiring a person rather than picking a feature.
  {
    key: "strategist",
    tab: "Campaign Strategist",
    headline: {
      lines: ["Plans the campaign, the budget,", "and who should see it."],
      joinOnDesktop: true,
    },
    who: {
      role: "Founder",
      category: "coffee subscription",
      face: "coffee",
    },
    chat: [
      {
        from: "user",
        segments: [
          { t: "Plan a campaign for " },
          { t: "@Morning Roast", kind: "product" },
        ],
        thumbs: [{ src: "/landing/create/ad-coffee.webp", label: "Morning Roast" }],
      },
      {
        from: "blot",
        label: "Planning",
        text: "$60 a day across 3 ad sets, 6 ads on 3 angles. You break even at $28 a sale and you make $34 gross, so there's room to test. Approve and I'll push it to Meta.",
      },
    ],
    panel: "campaign",
  },
  {
    key: "creative",
    tab: "Creative Strategist",
    headline: {
      lines: ["Turns your photo or a rival's ad", "into an ad that's yours."],
      joinOnDesktop: true,
    },
    who: {
      role: "Owner",
      category: "running shoes",
      face: "footwear",
    },
    chat: [
      {
        from: "user",
        segments: [{ t: "Make this one for my trail runner" }],
        thumbs: [
          {
            src: "/landing/showcase/ads/competitor.webp",
            label: "Competitor ad",
            source: "dragged",
          },
          {
            src: "/landing/showcase/ads/product.webp",
            label: "Your photo",
            source: "uploaded",
          },
        ],
      },
      {
        from: "blot",
        label: "Building ads",
        text: "That ad has run for a year, so the layout works. Same structure, same claim, your shoe and your colours. It's open in the editor to change before it ships.",
      },
    ],
    panel: "canvas",
  },
  {
    key: "analyst",
    tab: "Performance Analyst",
    headline: {
      lines: ["Reads the numbers every day", "and says what to do next."],
      joinOnDesktop: true,
    },
    who: {
      role: "Head of Growth",
      category: "skincare",
      face: "skincare",
    },
    chat: [
      { from: "user", text: "How are my campaigns doing?" },
      {
        from: "blot",
        label: "Analyzing",
        text: "Two of your three are profitable. Retargeting Set B is not. It spent $96 for 2 sales, so each one cost $48 against a $40 margin. Three things I'd do:",
      },
    ],
    panel: "analyze",
  },
  // Research is its own role because finding what already works in a market is
  // the job an agency does first and charges for separately. It goes last. The
  // tabs auto-advance, so order only decides what a reader lands on cold.
  //
  // The persona is eyewear because ResearchPanel's cards are eyewear brands.
  {
    key: "researcher",
    tab: "Researcher",
    headline: {
      lines: ["Finds what is already working", "in your market."],
      joinOnDesktop: true,
    },
    who: {
      role: "Marketing Lead",
      category: "eyewear",
      face: "eyewear",
    },
    chat: [
      {
        from: "user",
        segments: [{ t: "What's working in eyewear ads right now?" }],
      },
      {
        from: "blot",
        label: "Researching",
        // ⚠️ 1.2 years and 9 rewrites match the top card in ResearchPanel.
        // Change both together.
        text: "24 competitor ads are live in your market. The one that has run 1.2 years leads with the warranty, not the price, and it has been rewritten 9 times. That is the angle to test first.",
      },
    ],
    panel: "research",
  },
];
