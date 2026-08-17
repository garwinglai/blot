// Suggestion chips in the hero composer.
//
// These replaced three example prompts that faded in and out on a 5.5s timer.
// A rotating line can only ever show ONE capability at a time, so which of the
// three a visitor saw was down to when they happened to look, and the other two
// were invisible to anyone who did not wait ~15 seconds on the fold. Four static
// chips say all of it at once, in the time it takes to glance.
//
// Ordered by what a visitor is most likely to already have: someone running ads
// wants the first two, someone starting from nothing wants the last two.
//
// ⚠️ Every one of these is a real thing Blot does, and they are the words the
// product uses for them: analyze and generate are strategist tools, research is
// the competitor-ads pass, create ads is the creative pipeline. A chip naming
// something the product cannot do is a promise the first session breaks.
//
// ⚠️ LENGTH IS A LAYOUT CONSTRAINT. These wrap inside a card about 500px wide on
// desktop and 300px on a phone, and the set is tuned to break 2+2 rather than
// 3+1 — see the sizing note in HeroChatDemo. A longer label reflows that.
export const HERO_CHAT_PILLS = [
  "Analyze campaign",
  "Generate campaign",
  "Research competitors",
  "Create ads",
];
