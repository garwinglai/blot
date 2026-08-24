// The "See how others are using Blot" carousel: four scenes, one app frame.
//
// This section does THREE jobs in one space and the shape of this file follows
// them: `headline` is the value, `chat` + `panel` are the how, and `who` is the
// proof. A scene missing any one of those is not a scene, it is a screenshot.
//
// ⚠️ NOBODY HERE IS A NAMED PERSON, AND THAT IS DELIBERATE. A made-up name
// attached to a made-up company on a commercial page is a fabricated
// testimonial, whatever the intent. What is claimed instead is the shape of the
// audience — a role and the kind of business it runs — which is true, is what
// "community" actually means to a reader deciding if this is for them, and
// takes a real customer's name in the same slot the day there is one to use.
//
// `face` picks that operator's headshot (see PersonAvatar). Four different
// people across four scenes is the community signal. Nobody here is named and no
// company is, so what is claimed is a role and a kind of business — both true of
// Blot's users, neither an assertion about a particular customer.
//
// ⚠️ WHO IT IS NOW RIDES IN THE CHAT, NOT UNDER THE FRAME. It used to sit in an
// attribution strip along the bottom, which put the proof in the one band a
// reader has already left by the time they finish the panel. It reads above the
// person's own message now, in the same muted style as Blot's "Analyzing" label
// on the reply below it — so the two speakers introduce themselves the same way
// and the identity arrives WITH the words instead of after them.
//
// ⚠️ EVERY ASK IS A REAL ASK AND EVERY REPLY IS A CLAIM BLOT CAN MAKE. The
// numbers below are illustrative but they are internally consistent — $96 for 2
// sales IS $48 a sale, and $48 against a $40 margin IS the reason to pause. A
// reader who checks the arithmetic is exactly the reader worth keeping.
//
// ⚠️ TWO TURNS PER SCENE, HARD. One ask, one answer. The panel is the payoff and
// every extra line of transcript above it is a line spent not looking at it.
//
// ⚠️ `headline` IS A LIST OF LINES, NOT A SENTENCE, and the split is authored
// rather than left to the browser. Where the second line begins is doing real
// work in three of these four — "recommend actions", "With your approval" and
// "Then copy them" are each the turn the sentence takes, and a wrap that lands
// two words early buries it mid-row. `joinOnDesktop` lets a line pair flow back
// into one line from md up, for the cases where the break was only ever a phone
// measurement rather than a point being made.
//
// ⚠️ TWO SMALL COPY EDITS TO THE HEADLINES AS WRITTEN, both mechanical and
// neither changing the meaning: "meta" → "Meta" (it is a company, and this page
// links to it) and "that're" → "that are" (not a contraction written English
// has). The research line is two sentences now, with the imperative "copy" its
// author asked for.
//
// ⚠️ TAB ORDER IS Ads → Research → Campaign → Analyze, AND IT IS THE REVERSE OF
// WHAT IT WAS. The old order ran the product's own lifecycle — analyse, plan,
// research, build — on the argument that rebuilding a competitor's ad only means
// anything once you have been shown where that ad came from.
//
// This runs the READER's order instead, and leads with the finished picture: the
// ad is the thing anyone visiting an ads product actually wants to see, and it
// is the only scene whose value survives being looked at rather than read. What
// follows answers the questions it raises, in the order they arrive — where does
// the idea come from (Research), how does it get in front of anyone (Campaign),
// how do I know it worked (Analyze).
//
// ⚠️ SCENE ORDER SETS THE DEFAULT TAB. Whichever is first is what every visitor
// sees before touching anything, so this is a decision about the single most
// viewed frame in the section, not just about sequence.
export const SHOWCASE_SCENES = [
  {
    key: "generate",
    tab: "Ads",
    // One line, everywhere. Nothing here needs a beat.
    headline: { lines: ["Generate ads or upload your own."] },
    who: {
      role: "Owner",
      category: "running shoes",
      face: "footwear",
    },
    chat: [
      {
        from: "user",
        segments: [{ t: "Make this one for my trail runner" }],
        // ⚠️ TWO THUMBS, TWO DIFFERENT MOVES, AND THE MARKERS SAY WHICH IS WHICH.
        // The first was DRAGGED out of the research panel (paperclip); the second
        // was UPLOADED off the seller's own computer (tray arrow). Those are the
        // two ways an image gets into a Blot ad, and this row is the one place on
        // the page that shows both happening in the same sentence.
        //
        // The ORDER is the sentence: what to copy, then what to put in it.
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
        text: "Same layout, same claim, your shoe and your colours. It's open in the editor. Change anything you want before it ships.",
      },
    ],
    panel: "canvas",
  },
  {
    key: "research",
    tab: "Research",
    // ⚠️ TWO SENTENCES, AND THE SECOND ONE IS THE PERMISSION SLIP. "Find top
    // competitor ads" is a thing every research tool claims; "You can even copy
    // them" is the part that is only true here, and it only lands as its own
    // sentence. Run together with a comma it reads as one feature rather than as
    // a capability and the licence to use it.
    headline: {
      lines: ["Find top competitor ads.", "You can even copy them."],
    },
    who: {
      role: "Marketing Lead",
      category: "eyewear",
      face: "eyewear",
    },
    chat: [
      { from: "user", text: "Show me the top competitor ads in my market" },
      {
        from: "blot",
        text: "24 running right now. Lumen Optics has had one ad live for 1.2 years across 9 rewrites. Nobody pays to run a losing ad for a year, so that one converts.",
      },
    ],
    panel: "research",
  },
  {
    key: "campaign",
    tab: "Campaign",
    // ⚠️ THE SECOND LINE HOLDS AT EVERY WIDTH. "With your approval, of course"
    // is the whole promise of the product's human-in-the-loop bar, delivered as
    // an aside — and an aside only lands if it arrives after a beat. Run onto
    // the end of the first line it reads as a caveat somebody tacked on.
    headline: {
      lines: ["Plan and generate full campaigns in Meta.", "With your approval, of course."],
    },
    who: {
      role: "Founder",
      category: "coffee subscription",
      face: "coffee",
    },
    // ⚠️ COFFEE, NOT THE GREENS POWDER THIS SCENE STARTED AS. The panel lists
    // three ad sets with a thumbnail each, and there is exactly ONE greens ad in
    // the repo — the other two rows were showing coffee art under a greens
    // product name. Three genuinely different ads for one product is what "3
    // angles" MEANS, so the scene moved to the product that actually has three.
    chat: [
      {
        from: "user",
        // Segments, not a string with a regex over it — same call as
        // heroChatContent. There is no catalog on a landing page to match a
        // mention against, so marking the token by hand is the honest version.
        segments: [
          { t: "Run a campaign for " },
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
    key: "analyze",
    tab: "Analyze",
    // Two lines on a phone, one from md. The break is a fit, not a point: the
    // sentence has one clause and reads fine whole when there is room for it.
    //
    // The ampersand LEADS the second line rather than trailing the first. A row
    // ending on "&" leaves the eye holding a conjunction with nothing attached
    // to it; carried down, it hands the next line its own opening.
    headline: {
      lines: ["Analyze your campaign", "& recommend next steps."],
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
];
