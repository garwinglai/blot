// The briefs behind the landing gallery, one per tile.
//
// ⚠️ THIS FILE IS SCRIPT-SIDE ONLY, AND THE SPLIT IS DELIBERATE. What the browser
// needs from a tile is its file, its caption and its alt text, and that lives in
// src/content/gallery.js. What the GENERATOR needs is all of this — the business,
// the angle, the headline, the palette, the register — which is a few kilobytes
// of prompt material with no job in a page bundle. gen-gallery.mjs asserts the
// two lists have the same ids in the same order, so they cannot drift apart
// quietly.
//
// ⚠️ NO BUSINESS HAS A NAME, AND IT IS NOT ENOUGH TO LEAVE OUT `brandMark`.
// Every business below is invented, so a name rendered into a frame is a fake
// brand published on our own landing page — and worse, a name we made up may
// belong to somebody real. The first run passed a `name` on each business as
// harmless scaffolding, with brandMark null so the art director would never be
// asked to SET it in type. It set it anyway: the skincare frame came back with
// the invented company printed on the serum bottle's label, because a product
// shot needs a label on the product and the only words in the brief were the
// ones we gave it.
//
// Removing the name did not fix it. The rerun invented a DIFFERENT company and
// printed that on the bottle instead, which is the actual lesson: a product shot
// gets a label because bottles have labels, and if the brief supplies no name the
// image model writes one. There is no phrasing that reliably prevents this — and
// naming the prohibition summons it, so asking for an unbranded bottle is worse
// than saying nothing.
//
// So the fix is casting, not prompting: this gallery does not shoot products
// whose hero object carries printed branding. The skincare tile became a bedding
// tile for exactly this reason. Cast iron, stoneware, a candle, a bowl of dog
// food and a steel bottle all came back clean on the first run, because none of
// them needs writing on it to read as itself. Keep that rule when adding tiles.
//
// `business.name` stays out regardless — nothing in the brief needs it, since
// industry, description and audience are what pick the register and write the
// scene. The frames carry a headline, a CTA and callouts, which are claims about
// a category rather than about a company, and the captions on the page name the
// category for the same reason.
//
// ⚠️ THE `register` FIELD IS THE WHOLE POINT OF DOING IT THIS WAY. It is a real
// id out of businessTypeRegisters.js, passed to artDirectAd as `assignedRegister`,
// which means each tile is the production shot-selection system producing the
// shot it says it is. A gallery written as twelve hand-tuned image prompts would
// look the same and prove nothing about the product.
//
// Twelve tiles: six product businesses, six service businesses, interleaved so
// each marquee row carries both. Seven have a person or a pair of hands in frame,
// two are before-and-afters, and the rest are the shots that carry an argument
// without a human — because "we can only do lifestyle" is its own kind of narrow.

export const GALLERY_BRIEFS = [
  {
    id: "bedding-in-use",
    register: "payoff in use",
    aspect: "4:5",
    product: { name: "Linen bedding set", description: "A stonewashed French linen duvet cover and pillowcases in oatmeal" },
    business: {
      industry: "bedding ecommerce",
      description: "Sells linen bedding direct to consumers online",
      audience: "Adults 30 to 50 who sleep hot and have never owned good sheets",
    },
    angle: {
      label: "The reason you sleep through",
      hook: "Linen breathes, so you stop kicking the duvet off at 3am",
      buyer_reason: "They wake up too warm and blame the room",
      awareness: "problem_aware",
    },
    headline: "COOL AT 3AM.",
    callouts: ["FRENCH LINEN", "SOFTENS EACH WASH"],
    cta: "SHOP BEDDING",
    brand: { colors: ["#B9A88F", "#3A362F", "#F4F0E8"] },
  },
  {
    id: "barber-at-work",
    register: "the work being done",
    aspect: "4:5",
    business: {
      industry: "barber shop",
      description: "A two-chair barber shop taking walk-ins and online bookings",
      audience: "Men 25 to 50 living within five miles of the shop",
    },
    angle: {
      label: "In and out on your lunch break",
      hook: "Booked in thirty seconds, done in thirty minutes",
      buyer_reason: "Their old shop stopped taking walk-ins and they hate planning a haircut",
      awareness: "solution_aware",
    },
    headline: "WALK IN. SIT DOWN.",
    callouts: ["OPEN 7 DAYS", "FROM $28"],
    cta: "BOOK A CHAIR",
    brand: { colors: ["#123B3B", "#E4D8C3", "#C9873F"] },
  },
  {
    id: "cookware-demo",
    register: "demo / proof",
    aspect: "4:5",
    product: { name: "Cast iron skillet", description: "A pre-seasoned 10 inch cast iron skillet with a helper handle" },
    business: {
      industry: "cookware ecommerce",
      description: "Sells a single line of cast iron cookware online",
      audience: "Home cooks 30 to 55 who own too many pans that do not last",
    },
    angle: {
      label: "The last pan you buy",
      hook: "Stove to oven, and it outlives you",
      buyer_reason: "They have replaced three non-stick pans in four years",
      awareness: "solution_aware",
    },
    headline: "ONE PAN. STOVE TO OVEN.",
    callouts: ["PRE-SEASONED", "LIFETIME PAN"],
    cta: "SHOP THE SKILLET",
    brand: { colors: ["#8C2F1E", "#1C1A17", "#EFE3D2"] },
  },
  {
    id: "cleaning-before-after",
    register: "before / after",
    aspect: "4:5",
    business: {
      industry: "house cleaning service",
      description: "A residential cleaning service covering one metro area",
      audience: "Working households 30 to 55 who have run out of weekend",
    },
    angle: {
      label: "Get your Saturday back",
      hook: "Three hours of someone else's time buys you the whole weekend",
      buyer_reason: "They are spending their only free day cleaning",
      awareness: "problem_aware",
    },
    headline: "SAME KITCHEN. THREE HOURS LATER.",
    callouts: ["INSURED", "FLAT RATE"],
    cta: "GET A QUOTE",
    brand: { colors: ["#1E5F8C", "#F3F6F8", "#7FC4A8"] },
  },
  {
    id: "bottle-ugc",
    register: "UGC",
    aspect: "4:5",
    product: { name: "Insulated water bottle", description: "A 32oz double-walled stainless steel bottle in matte sage" },
    business: {
      industry: "drinkware ecommerce",
      description: "Sells insulated bottles and tumblers direct to consumers",
      audience: "Commuters and gym-goers 22 to 40 who drink warm water by noon",
    },
    angle: {
      label: "Still cold at the end of the day",
      hook: "Ice at 8am, ice at 4pm",
      buyer_reason: "Every bottle they have owned goes lukewarm by lunch",
      awareness: "product_aware",
    },
    headline: "STILL COLD AT 4PM.",
    callouts: ["24H COLD", "FITS A CUP HOLDER"],
    cta: "SHOP BOTTLES",
    brand: { colors: ["#2F6F4E", "#F0EDE6", "#D9A441"] },
  },
  {
    id: "dentist-moment",
    register: "the customer's moment",
    aspect: "4:5",
    business: {
      industry: "dental clinic",
      description: "A neighbourhood dental practice taking new patients",
      audience: "Adults 25 to 60 who have put off a check-up for years",
    },
    angle: {
      label: "The appointment nobody dreads",
      hook: "Evening slots, no lecture, and you know the price first",
      buyer_reason: "They avoided the dentist because the last one made them feel judged",
      awareness: "problem_aware",
    },
    headline: "NOBODY DREADS THIS ONE.",
    callouts: ["EVENING SLOTS", "PRICE UP FRONT"],
    cta: "BOOK A CHECK-UP",
    brand: { colors: ["#2A6E8F", "#EAF3F7", "#F2A65A"] },
  },
  {
    id: "dogfood-payoff",
    register: "payoff in use",
    aspect: "4:5",
    product: { name: "Fresh dog food", description: "Gently cooked fresh dog food portioned in a weekly box" },
    business: {
      industry: "pet food ecommerce",
      description: "Sells fresh cooked dog food on a weekly subscription",
      audience: "Dog owners 30 to 55 with a fussy eater or a dog with a sensitive stomach",
    },
    angle: {
      label: "The fussy dog finishes it",
      hook: "Real food, and the bowl comes back empty",
      buyer_reason: "Their dog walks away from kibble and they are tired of throwing it out",
      awareness: "problem_aware",
    },
    headline: "THE BOWL COMES BACK EMPTY.",
    callouts: ["GENTLY COOKED", "VET FORMULATED"],
    cta: "TRY A SAMPLE BOX",
    brand: { colors: ["#C6702A", "#2E2A24", "#F1E4CE"] },
  },
  {
    id: "landscape-before-after",
    register: "before / after",
    aspect: "4:5",
    business: {
      industry: "landscaping contractor",
      description: "A landscaping crew doing garden clearance and planting for homeowners",
      audience: "Homeowners 35 to 65 with a garden that got away from them",
    },
    angle: {
      label: "One weekend, not one season",
      hook: "A crew of four turns it around before Monday",
      buyer_reason: "The garden is too far gone to start themselves",
      awareness: "solution_aware",
    },
    headline: "SAME YARD. ONE WEEKEND.",
    callouts: ["FIXED QUOTE", "WASTE TAKEN AWAY"],
    cta: "BOOK A WALKTHROUGH",
    brand: { colors: ["#3B6B2F", "#EFE9D8", "#B4531F"] },
  },
  {
    id: "candle-benefit",
    register: "benefit stack",
    aspect: "4:5",
    product: { name: "Soy candle", description: "A hand-poured soy candle in a ribbed amber glass vessel" },
    business: {
      industry: "home fragrance ecommerce",
      description: "Hand-pours a small range of soy candles and sells them online",
      audience: "Gift buyers and home decorators 25 to 50",
    },
    angle: {
      label: "Burns twice as long",
      hook: "Sixty hours from one candle",
      buyer_reason: "Cheap candles tunnel and die in a fortnight",
      awareness: "product_aware",
    },
    headline: "60 HOURS OF BURN.",
    callouts: ["SOY WAX", "COTTON WICK", "HAND POURED"],
    cta: "SHOP SCENTS",
    brand: { colors: ["#7A5C3E", "#F5EFE3", "#2C2318"] },
  },
  {
    id: "hvac-work",
    register: "the work being done",
    aspect: "4:5",
    business: {
      industry: "hvac contractor",
      description: "An HVAC company doing repairs and installs for homeowners",
      audience: "Homeowners 35 to 65 whose system has failed in a heatwave",
    },
    angle: {
      label: "Fixed today, not next week",
      hook: "Same-day slots when everyone else is booked out",
      buyer_reason: "Their house is 88 degrees and the first three companies said Thursday",
      awareness: "solution_aware",
    },
    headline: "FIXED TODAY, NOT THURSDAY.",
    callouts: ["SAME-DAY SLOTS", "LICENSED"],
    cta: "BOOK A VISIT",
    brand: { colors: ["#1F4E79", "#F2C14E", "#F4F6F8"] },
  },
  {
    id: "ceramics-in-situ",
    register: "in-situ",
    aspect: "4:5",
    product: { name: "Stoneware mug", description: "A hand-thrown stoneware mug with a speckled sage glaze" },
    business: {
      industry: "ceramics ecommerce",
      description: "A small pottery studio selling hand-thrown mugs and bowls online",
      audience: "Buyers 28 to 55 who want one good mug rather than a set of six",
    },
    angle: {
      label: "The one you reach for",
      hook: "The mug that ends up in the sink every night",
      buyer_reason: "They have a cupboard of mugs and use the same one daily",
      awareness: "unaware",
    },
    headline: "MADE FOR MONDAY MORNINGS.",
    callouts: ["HAND THROWN", "DISHWASHER SAFE"],
    cta: "SHOP MUGS",
    brand: { colors: ["#4A5D52", "#E8E2D6", "#C4703F"] },
  },
  {
    id: "yoga-place",
    register: "the place",
    aspect: "4:5",
    business: {
      industry: "yoga studio",
      description: "A neighbourhood yoga studio running morning and evening classes",
      audience: "Adults 25 to 55 within a ten minute drive who have never been to a class",
    },
    angle: {
      label: "Close enough that you actually go",
      hook: "Ten minutes from your door, so there is no excuse left",
      buyer_reason: "They have a membership somewhere they never drive to",
      awareness: "problem_aware",
    },
    headline: "TEN MINUTES FROM YOUR DOOR.",
    callouts: ["FIRST CLASS FREE", "MATS PROVIDED"],
    cta: "CLAIM A FREE CLASS",
    brand: { colors: ["#6B4E7A", "#F2ECF5", "#D8A657"] },
  },
];
