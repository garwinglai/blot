// Example prompts scrolling in the hero composer.
//
// Written as SEGMENTS, not strings with a regex over them. The real composer
// highlights a mention by matching it against the products and assets that
// account actually owns (parseContent, label-driven, longest-first), and there
// is no catalog on a landing page to match against. Marking the token by hand
// is the honest version of that: no parser here can be wrong about where a
// multi-word product title ends, because nothing is parsing.
//
// `kind` maps to the same two things the product means by them, and the demo
// borrows the product's own colours for each (see HeroChatPrompts):
//   product — "@" references something in the catalog
//   asset   — "#" references an image the account already has
//
// ⚠️ These are the two triggers the composer really has, used the way it really
// uses them. This card is the first time most visitors see "@" and "#" at all,
// so a made-up trigger here teaches a shortcut that does not exist, and the
// first session is where they find that out.
//
// ⚠️ EVERY SENTENCE IS A REAL ASK. Build a campaign, refresh the ads on a
// product, generate new creative from an existing image, ask why something is
// losing money — strategist, creative and analyst work in that order. Nothing
// here promises a tool that isn't wired.
//
// ⚠️ LENGTH IS A LAYOUT CONSTRAINT, and a harder one than the chips it
// replaced. Each row is a FIXED 28px so the loop stays even, which means a
// sentence that overruns gets TRUNCATED rather than reflowed — it loses its own
// ending, silently, on the narrowest phone only.
//
// The budget is 218px, not the card's 272px. The send button sits inline at the
// bottom right of the same row and takes 40px plus a 12px gap off every line.
// At 13px that is about 31 characters, and every line below is 30 or under.
//
// ⚠️ These were all 32-35 characters when the button had a row to itself, and
// four of the six truncated the moment it moved inline. If the button ever goes
// back to its own row these can grow again — and if anything else joins that
// row, they have to shrink. Measure the two together, don't estimate.
//
// Ordered so the two triggers alternate. Someone who glances twice should see
// one of each rather than two of the same, because the point of the strip is
// that there are two.
//
// NOTE: this file used to export HERO_CHAT_PILLS — four static suggestion
// chips ("Analyze campaign", "Generate campaign", …). Those replaced an older
// 5.5s cross-fade of three example prompts, on the grounds that a rotating line
// shows one capability at a time. The scroll answers that differently: it is
// continuous rather than timed, so there is no moment where the card is showing
// one thing and hiding the rest, and a reader can wait a beat for the next.
export const HERO_CHAT_PROMPTS = [
  [{ t: "New campaign for " }, { t: "@Daily Greens", kind: "product" }],
  [{ t: "3 new ads from " }, { t: "#summer-hero", kind: "asset" }],
  [{ t: "Is " }, { t: "@Recovery Balm", kind: "product" }, { t: " profitable?" }],
  [{ t: "More ads like " }, { t: "#studio-shot", kind: "asset" }],
  [{ t: "Refresh " }, { t: "@Hydrating Serum", kind: "product" }, { t: " ads" }],
  [{ t: "Turn " }, { t: "#founder-photo", kind: "asset" }, { t: " into an ad" }],
];
