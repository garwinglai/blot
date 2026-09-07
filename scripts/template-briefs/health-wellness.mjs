// Health & Wellness — 15 templates across 4 invented businesses.
//
// ⚠️ CASTING: THE DOSE, NOT THE TUB. Supplement packaging — a tub, a pill bottle,
// a sachet, a blister pack — is a lettering magnet and will come back with an
// invented brand and often an invented dosage panel. What is safe is the dose
// itself and the ritual around it: capsules in a palm, powder in a scoop, a
// powder clouding into water, a mug on a bedside table, the morning glass by the
// sink. See casting.mjs.
//
// ⚠️ NO OUTCOME CLAIMS, AND THIS IS A DELIVERY CONSTRAINT, NOT SQUEAMISHNESS.
// industriesMeta.js flags this industry with restrictedFlags ["supplements",
// "weight_loss"]: Meta age-gates these ads and can require policy permission
// before they deliver at all. A template that models "lose 11 lbs in 6 weeks"
// teaches an owner to write the ad that gets their account restricted. So every
// headline here is about the ROUTINE — when you take it, what it tastes like,
// whether you remember to — and never about a result in the body.

const powder = {
  product: { name: "Daily greens powder", description: "A fine green powder, shown in a steel scoop and clouding into a glass of water" },
  business: {
    industry: "supplements ecommerce",
    description: "Sells a daily greens powder direct to consumers online",
    audience: "Adults 30 to 55 who eat well on weekdays and badly at weekends",
  },
  brand: { colors: ["#5C7A4A", "#22201B", "#F6F4EC"] },
};

const capsules = {
  product: { name: "Daily capsules", description: "Plain matte capsules, shown loose in an open palm" },
  business: {
    industry: "supplements ecommerce",
    description: "Sells a simple daily vitamin regimen direct to consumers online",
    audience: "Adults 30 to 60 who own four half-finished bottles already",
  },
  brand: { colors: ["#3F5E7A", "#1E1C19", "#F7F5EF"] },
};

const tea = {
  product: { name: "Evening tea", description: "A loose herbal infusion, shown steeping in a clear glass mug" },
  business: {
    industry: "wellness ecommerce",
    description: "Sells caffeine-free evening infusions direct to consumers online",
    audience: "Adults 28 to 55 who wind down with their phone and regret it",
  },
  brand: { colors: ["#7A5C7A", "#211E22", "#F8F5F2"] },
};

const electrolyte = {
  product: { name: "Electrolyte mix", description: "A pale mineral powder, shown dissolving in a glass bottle of water" },
  business: {
    industry: "supplements ecommerce",
    description: "Sells an unsweetened electrolyte mix direct to consumers online",
    audience: "Adults 25 to 50 who train early and drink coffee before water",
  },
  brand: { colors: ["#2F6E8F", "#1C1B18", "#F4F6F5"] },
};

export const HEALTH_WELLNESS = {
  industry: "health_wellness",
  label: "Health & Wellness",
  businessType: "ecommerce",
  casts: { powder, capsules, tea, electrolyte },
  templates: [
    {
      id: "health-wellness-01", cast: "powder", register: "demo / proof", aspect: "4:5",
      angle: { label: "It actually dissolves", hook: "No grit at the bottom of the glass", buyer_reason: "Every greens powder they have tried settled into sludge", awareness: "problem_aware" },
      headline: "NO SLUDGE AT THE BOTTOM.", callouts: ["DISSOLVES COLD"], cta: "SHOP GREENS",
      alt: "Supplement ad showing green powder clouding evenly into a glass of water",
    },
    {
      id: "health-wellness-02", cast: "capsules", register: "problem moment", aspect: "1:1",
      angle: { label: "The half-finished shelf", hook: "Four bottles, none of them finished", buyer_reason: "They keep starting regimens and abandoning them", awareness: "unaware" },
      headline: "YOU ALREADY OWN FOUR.", callouts: [], cta: "SEE THE ROUTINE",
      alt: "Supplement ad showing loose capsules in an open palm above a kitchen counter",
    },
    {
      id: "health-wellness-03", cast: "tea", register: "payoff in use", aspect: "4:5",
      angle: { label: "The hour before bed", hook: "Something to hold that is not your phone", buyer_reason: "They scroll until they fall asleep badly", awareness: "problem_aware" },
      headline: "PUT THE PHONE DOWN.", callouts: ["CAFFEINE FREE"], cta: "SHOP EVENING TEA",
      alt: "Wellness ad showing a glass mug of steeping herbal tea on a bedside table",
    },
    {
      id: "health-wellness-04", cast: "electrolyte", register: "in-situ", aspect: "4:5",
      angle: { label: "Before the coffee", hook: "Water first, coffee second", buyer_reason: "They start the day dehydrated and caffeinated", awareness: "unaware" },
      headline: "WATER BEFORE COFFEE.", callouts: [], cta: "SHOP ELECTROLYTES",
      alt: "Supplement ad showing a glass water bottle with dissolving minerals on a kitchen counter at dawn",
    },
    {
      id: "health-wellness-05", cast: "powder", register: "benefit stack", aspect: "1:1",
      angle: { label: "What is in the scoop", hook: "Unflavoured, unsweetened, and it mixes into anything", buyer_reason: "Sweetened greens taste like a penalty", awareness: "solution_aware" },
      headline: "IT TASTES OF NOTHING.", callouts: ["UNSWEETENED", "MIXES INTO ANYTHING"], cta: "SHOP GREENS",
      alt: "Supplement ad with a steel scoop of green powder above short outcome lines",
    },
    {
      id: "health-wellness-06", cast: "capsules", register: "benefit stack", aspect: "4:5",
      angle: { label: "Two, not eleven", hook: "Two capsules in the morning and that is the whole routine", buyer_reason: "A regimen they cannot keep up is a regimen they quit", awareness: "problem_aware" },
      headline: "TWO IN THE MORNING.", callouts: ["ONE BOTTLE", "NO SCHEDULE TO LEARN"], cta: "SEE THE ROUTINE",
      alt: "Supplement ad with capsules in a palm above short outcome lines",
    },
    {
      id: "health-wellness-07", cast: "tea", register: "in-situ", aspect: "1:1",
      angle: { label: "On the bedside table", hook: "It becomes the signal that the day is over", buyer_reason: "They have no marker between work and sleep", awareness: "unaware" },
      headline: "THE DAY IS OVER.", callouts: [], cta: "SHOP EVENING TEA",
      alt: "Wellness ad showing a mug of herbal tea on a bedside table beside a lamp",
    },
    {
      id: "health-wellness-08", cast: "electrolyte", register: "demo / proof", aspect: "1:1",
      angle: { label: "Clear, not cloudy", hook: "It goes clear in cold water without shaking for a minute", buyer_reason: "Their last mix clumped against the bottle", awareness: "product_aware" },
      headline: "CLEAR IN COLD WATER.", callouts: [], cta: "SHOP ELECTROLYTES",
      alt: "Supplement ad showing mineral powder dissolving clear in a glass bottle",
    },
    {
      id: "health-wellness-09", cast: "powder", register: "payoff in use", aspect: "4:5",
      angle: { label: "Into the smoothie", hook: "It disappears into whatever you already drink", buyer_reason: "They will not add a new step to the morning", awareness: "solution_aware" },
      headline: "ADD IT TO WHAT YOU ALREADY DRINK.", callouts: [], cta: "SHOP GREENS",
      alt: "Supplement ad showing green powder being stirred into a breakfast smoothie",
    },
    {
      id: "health-wellness-10", cast: "capsules", register: "studio packshot", aspect: "1:1",
      angle: { label: "Nothing added", hook: "Plain capsules, no dyes, no coatings", buyer_reason: "They react to fillers and cannot tell which ones", awareness: "solution_aware" },
      headline: "NO DYES. NO COATINGS.", callouts: [], cta: "SEE THE ROUTINE",
      alt: "Supplement ad showing plain matte capsules alone on a seamless coloured sweep",
    },
    {
      id: "health-wellness-11", cast: "tea", register: "benefit stack", aspect: "4:5",
      angle: { label: "What is in it", hook: "Whole leaf, caffeine free, and it does not taste of liquorice", buyer_reason: "Every evening blend they have tried tastes the same", awareness: "product_aware" },
      headline: "NO LIQUORICE.", callouts: ["WHOLE LEAF", "CAFFEINE FREE"], cta: "SHOP EVENING TEA",
      alt: "Wellness ad with loose herbal leaves above short outcome lines",
    },
    {
      id: "health-wellness-12", cast: "electrolyte", register: "problem moment", aspect: "4:5",
      angle: { label: "The 3pm flatline", hook: "The slump that a fourth coffee does not fix", buyer_reason: "They keep reaching for caffeine and it stops working", awareness: "problem_aware" },
      headline: "THE FOURTH COFFEE ISN'T IT.", callouts: [], cta: "SHOP ELECTROLYTES",
      alt: "Supplement ad showing a desk at mid afternoon with an empty coffee cup and a water bottle",
    },
    {
      id: "health-wellness-13", cast: "powder", register: "UGC", aspect: "4:5",
      // ⚠️ NO TUB, EVEN WHEN THE ARGUMENT IS ABOUT THE TUB. The first run put one
      // in frame and it read "DAILY GREENS CO". The header's rule is the dose, not
      // the container — so "nearly finished" is shown as the last scoop scraping a
      // shallow bottom, which makes the same point with nothing to label.
      angle: { label: "Sixty days in", hook: "A scoop scraping the last powder off a shallow bottom, held over a glass", buyer_reason: "Finishing one is the actual test", awareness: "product_aware" },
      headline: "I ACTUALLY FINISHED IT.", callouts: [], cta: "SHOP GREENS",
      alt: "Supplement ad with a handheld phone-camera feel showing a scoop scraping the last green powder",
    },
    {
      id: "health-wellness-14", cast: "capsules", register: "in-situ", aspect: "4:5",
      angle: { label: "Next to the kettle", hook: "Kept where the morning already happens", buyer_reason: "Out of sight is why the last bottle went unfinished", awareness: "unaware" },
      headline: "KEEP IT BY THE KETTLE.", callouts: [], cta: "SEE THE ROUTINE",
      alt: "Supplement ad showing capsules in a small dish beside a kettle on a kitchen counter",
    },
    {
      id: "health-wellness-15", cast: "tea", register: "demo / proof", aspect: "1:1",
      angle: { label: "The steep", hook: "Colour comes up in ninety seconds, so you are not waiting", buyer_reason: "Herbal tea usually means pale water", awareness: "problem_aware" },
      headline: "NINETY SECONDS.", callouts: [], cta: "SHOP EVENING TEA",
      alt: "Wellness ad showing herbal tea colouring the water in a clear glass mug",
    },
  ],
};
