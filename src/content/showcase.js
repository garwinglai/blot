// The "What you can do" carousel: three roles, one app frame.
//
// ⚠️ THE TABS ARE ROLES NOW, NOT FEATURES. They read Ads / Research / Campaign
// / Analyze / Page Audit — five things the software does — and a reader
// counting features is not a reader deciding to buy. Campaign Strategist,
// Creative Strategist and Performance Analyst are three people an agency would
// bill you for, which is the comparison the whole page is built on.
//
// ⚠️ RESEARCH AND PAGE AUDIT ARE NO LONGER SHOWN. Both are real features and
// both panels are still on disk (ResearchPanel, PageAuditPanel); they folded
// into the roles that own them — competitor research is what a creative
// strategist does before making an ad, a landing page audit is what a
// performance analyst does when the clicks are not converting. Five tabs also
// could not fit a phone without scrolling, which hid whichever came last.
//
// Each scene is `chat` + `panel`: the ask and the artifact. `who` is the proof.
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
// ⚠️ `headline` IS NO LONGER RENDERED ANYWHERE. It was the one-sentence line
// between the tab rail and the frame. It went out while SHOWCASE_HEADER still
// carried three lines of prose above the rail, since two explanatory bands
// sandwiching a control meant the reader had to hold the first across the
// buttons to reach the second. The header's prose has since gone as well, and
// this still stays out — the frame below shows each role working, so a sentence
// describing what is about to be shown only delays it.
// The copy is kept rather than deleted because it is good and per-role, and
// bringing it back is one block in Showcase.jsx — but nothing reads it today, so
// edits here change nothing on screen. Everything below describes how it USED to
// render.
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
/**
 * The header over the carousel: a title, and the two modes as a pair of chips.
 *
 * ⚠️ THIS BAND USED TO BE FOUR ROWS OF TYPE AND IS NOW TWO. It ran a two-column
 * heading ("You do the work" / "Blot does the work", each with its own note), a
 * sentence under that ("Blot sees your business and what you're working on"),
 * the tab rail, and then a per-scene description — roughly 200px of prose before
 * a reader reached the one thing in the section worth looking at, which is the
 * workspace itself.
 *
 * The two-column heading was making a real point and it is not lost: it moved
 * ONTO the thing it describes. `modes` renders as two chips under the title, and
 * `panelLabels` puts the same two words on the frame's two halves, so the left
 * chip and the left panel say "You work" and the right chip and the right column
 * say "Blot works". The mapping is now shown rather than asserted.
 *
 * ⚠️ THE TWO MODE STRINGS AND THE TWO PANEL LABELS MUST STAY IDENTICAL. They are
 * one idea printed twice, a screen apart; if they drift the chips stop reading
 * as a legend for the frame and become a second, competing claim.
 */
export const SHOWCASE_HEADER = {
  // ⚠️ THE TITLE IS A QUESTION NOW. It has been three things: "What you can do"
  // (a category label), "Do the work, or ask Blot to" (the choice, offered before
  // the reader knew what the work was), and "Here's what Blot is trained to do"
  // (a claim). This one asks the reader's own question back at them, which is
  // the sentence actually in their head at this point on the page — a visitor
  // three sections into an AI ads product is deciding whether it can do anything
  // real, and the tabs and frame below are the answer.
  //
  // It is also the shortest of the four at 17 characters, and it is now the only
  // text in the band above the rail — the subhead that used to sit under it went
  // out with this change, because a question does not want its answer in the
  // line directly beneath it.
  //
  // ⚠️ "what can YOU do WITH Blot", not "what can Blot do". One word of
  // difference and it moves the subject of the sentence from the software to the
  // reader, which is the same move the whole repositioning is making: Blot is
  // something you use, not something that runs. The tabs below name roles you
  // direct, so the question now agrees with its own answer.
  //
  // ⚠️ TWO LINES ON A PHONE, ONE FROM md. At 24 characters it needs ~324px
  // against the 312px a 360px screen has, so it breaks; the halves are 15 and 10
  // characters, and the break lands before the prepositional phrase, which is
  // where the sentence would pause read aloud.
  title: ["What can you do", "with Blot?"],

  // ⚠️ THERE IS NO SUBHEAD ANY MORE, and the slot has now held three different
  // things. Chips naming the two modes (which read as a second tab row), then a
  // three-sentence stanza opening on "Everyone has different comfort levels with
  // AI", then one line: "Whether you want Blot to do all the work, or just ask
  // for guidance". That last one is worth keeping recoverable — it is good copy
  // and it is one line to retype — but it went out with the title change, not
  // because it was weak. "What can Blot do?" is a question, and a question does
  // not want its answer in the line directly beneath it; the tabs and the frame
  // are the answer, and a sentence in between is spent before the reader gets
  // there.
  //
  // If prose returns to this slot, ShowcaseHeader has the constraint it has to
  // meet: plain text, not control-shaped, or the band reads as two tab rows.
  panelLabels: {
    panel: { label: "You work", note: "Blot guides" },
    chat: { label: "Blot works", note: "You guide" },
  },
};

export const SHOWCASE_SCENES = [
  // ⚠️ SCENE ORDER SETS THE DEFAULT TAB. Whichever is first is what every
  // visitor sees before touching anything, so this is a decision about the most
  // viewed frame in the section. The strategist leads because planning the
  // campaign is the job a reader is least sure they can do themselves.
  //
  // ⚠️ `tab` IS THE ONLY LABEL NOW, AND IT IS ALWAYS THE WHOLE ROLE. Each scene
  // used to carry a `tabLines` pair as well, splitting the name onto two rows so
  // it would fit a phone; the rail scrolls now, so nothing has to fit and the
  // pair is gone.
  //
  // What has survived three different rail designs is the rule that produced it:
  // NEVER SHORTEN THESE TO ONE WORD. "Campaign / Creative / Performance" fits
  // any layout and throws away the half of each name that does the selling —
  // "Strategist" and "Analyst" are the words that say you are hiring a person
  // rather than picking a feature, which is the whole reason the tabs are roles.
  {
    key: "strategist",
    tab: "Campaign Strategist",
    // ⚠️ `headline` IS A LIST OF LINES, NOT A SENTENCE, and the split is
    // authored rather than left to the browser. The break is where the sentence
    // turns — the job, then the part a reader doubts they can do themselves —
    // and a wrap landing two words early buries it mid-row. `joinOnDesktop`
    // flows a pair back into one line from md up, for breaks that were only
    // ever a phone measurement.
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
  // ⚠️ RESEARCH IS BACK AS ITS OWN ROLE. The header comment above says research
  // "folded into the roles that own them — competitor research is what a creative
  // strategist does before making an ad". That was true of the WORKFLOW and
  // wrong about the JOB: finding out what is already working in a market is the
  // thing an agency does first and charges for separately, and burying it inside
  // Creative Strategist meant the page never claimed it out loud.
  //
  // ⚠️ IT GOES LAST, WHICH IS A DECISION ABOUT THE ROTATION. The tabs auto-
  // advance, so every scene is seen; order decides only what a reader lands on
  // cold, and the strategist still opens because planning the campaign is the
  // job a visitor is least sure they can do themselves.
  //
  // The persona is eyewear because the panel is: ResearchPanel's three cards are
  // Lumen Optics, Northbound and Fieldnote Supply. `eyewear` is also the one
  // generated face not yet spoken for, so four scenes are four different people.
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
        // ⚠️ EVERY NUMBER HERE MATCHES THE PANEL BESIDE IT. 1.2 years and 9
        // rewrites are the top card in ResearchPanel, and a reader who checks
        // one against the other is exactly the reader worth keeping. If those
        // ads change, this changes.
        text: "24 competitor ads are live in your market. The one that has run 1.2 years leads with the warranty, not the price, and it has been rewritten 9 times. That is the angle to test first.",
      },
    ],
    panel: "research",
  },
];
