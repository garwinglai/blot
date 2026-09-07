// Food & Beverage — 15 templates across 4 invented businesses.
//
// ⚠️ CASTING: SHOOT THE FOOD, NEVER THE PACKAGE. A bag, a carton, a can, a jar
// lid and a box are the purest lettering magnets in casting.mjs — packaging
// exists to carry a name, so the model supplies one every time. The food itself
// carries nothing: a cut loaf, a pour, a plated dish, produce in a crate, coffee
// blooming in a filter. That is also the better ad, because a package sells
// nothing a hungry person wants to look at.
//
// The one place this bites is that "studio packshot" usually means the pack. Here
// it means the food alone on a sweep, which is what the register actually asks
// for — the product's own look carrying the whole argument.

const bread = {
  product: { name: "Sourdough loaf", description: "A dark-crusted naturally leavened sourdough loaf, open crumb, cut on a board" },
  business: {
    industry: "specialty food ecommerce",
    description: "Ships naturally leavened bread direct to consumers",
    audience: "Adults 30 to 60 who have given up on supermarket bread",
  },
  brand: { colors: ["#8C6239", "#2A2520", "#F6F1E7"] },
};

const coffee = {
  product: { name: "Single origin coffee", description: "Freshly ground single origin coffee, shown blooming in a pour-over filter" },
  business: {
    industry: "coffee ecommerce",
    description: "Roasts and ships single origin coffee direct to consumers",
    audience: "Adults 25 to 55 who make coffee at home every morning",
  },
  brand: { colors: ["#4A3728", "#C97B3C", "#F7F3EC"] },
};

const oliveOil = {
  product: { name: "Cold pressed olive oil", description: "A green early-harvest olive oil, shown poured over food and pooled on a plate" },
  business: {
    industry: "specialty food ecommerce",
    description: "Ships single-estate olive oil direct to consumers",
    audience: "Adults 30 to 65 who cook most nights and buy oil by the litre",
  },
  brand: { colors: ["#6B7A3A", "#242219", "#F8F5EA"] },
};

const chocolate = {
  product: { name: "Dark chocolate", description: "A thick bar of single-origin dark chocolate, unwrapped and snapped in half" },
  business: {
    industry: "confectionery ecommerce",
    description: "Makes and ships small-batch dark chocolate direct to consumers",
    audience: "Adults 28 to 60 who buy chocolate as a small weekly luxury",
  },
  brand: { colors: ["#3B2318", "#D4A24C", "#F5EFE4"] },
};

export const FOOD_BEVERAGE = {
  industry: "food_beverage",
  label: "Food & Beverage",
  businessType: "ecommerce",
  casts: { bread, coffee, oliveOil, chocolate },
  templates: [
    {
      id: "food-beverage-01", cast: "bread", register: "demo / proof", aspect: "4:5",
      angle: { label: "The crumb is the proof", hook: "An open irregular crumb only comes from a long ferment", buyer_reason: "They cannot tell real sourdough from supermarket sourdough", awareness: "unaware" },
      headline: "THAT'S A 36 HOUR CRUMB.", callouts: ["NATURALLY LEAVENED"], cta: "ORDER A LOAF",
      alt: "Bakery ad showing a sourdough loaf cut open to reveal an irregular open crumb",
    },
    {
      id: "food-beverage-02", cast: "coffee", register: "payoff in use", aspect: "4:5",
      angle: { label: "The morning it fixes", hook: "Ground fresh means the first cup is the good one", buyer_reason: "Their coffee has tasted flat for months and they blame the machine", awareness: "problem_aware" },
      headline: "IT'S NOT YOUR MACHINE.", callouts: ["ROASTED TO ORDER"], cta: "SHOP COFFEE",
      alt: "Coffee ad showing water poured over blooming grounds in a filter at a kitchen counter",
    },
    {
      id: "food-beverage-03", cast: "oliveOil", register: "studio packshot", aspect: "1:1",
      angle: { label: "The colour tells you", hook: "Early harvest oil runs green, not gold", buyer_reason: "They buy on price and get last year's oil", awareness: "solution_aware" },
      headline: "GREEN MEANS FRESH.", callouts: [], cta: "SHOP OLIVE OIL",
      alt: "Olive oil ad showing green oil pooled on a white plate against a plain sweep",
    },
    {
      id: "food-beverage-04", cast: "chocolate", register: "demo / proof", aspect: "1:1",
      angle: { label: "The snap", hook: "Properly tempered chocolate breaks clean instead of bending", buyer_reason: "They have had chocolate that turned chalky", awareness: "product_aware" },
      headline: "LISTEN FOR THE SNAP.", callouts: [], cta: "SHOP CHOCOLATE",
      alt: "Chocolate ad showing a thick dark bar snapped cleanly in half",
    },
    {
      id: "food-beverage-05", cast: "bread", register: "in-situ", aspect: "1:1",
      angle: { label: "Wednesday toast", hook: "It is still good on day four, toasted", buyer_reason: "Good bread going stale is why they stopped buying it", awareness: "problem_aware" },
      headline: "STILL GOOD ON THURSDAY.", callouts: [], cta: "ORDER A LOAF",
      alt: "Bakery ad showing toasted sourdough on a plate on a kitchen table",
    },
    {
      id: "food-beverage-06", cast: "coffee", register: "benefit stack", aspect: "1:1",
      angle: { label: "What roasted to order means", hook: "Roasted the day it ships, ground the way your machine wants it", buyer_reason: "They do not know why supermarket beans taste dull", awareness: "unaware" },
      headline: "ROASTED THE DAY IT SHIPS.", callouts: ["GROUND TO ORDER", "NO BULK STOCK"], cta: "SHOP COFFEE",
      alt: "Coffee ad with a filter of fresh grounds above short outcome lines",
    },
    {
      id: "food-beverage-07", cast: "oliveOil", register: "payoff in use", aspect: "4:5",
      // ⚠️ A POUR NEEDS A VESSEL, AND A BOTTLE IS A LABEL. The first run returned
      // a glass bottle reading "SOLAIA" — the casting rule said shoot the food,
      // but "poured over" forces a container into frame and the model labels it.
      // Naming a stoneware cruet gives the pour a vessel with no label surface.
      angle: { label: "Finishing, not frying", hook: "Oil poured from a small stoneware cruet over a finished dish, at the table", buyer_reason: "They cook with their best oil and waste it", awareness: "unaware" },
      headline: "ADD IT LAST.", callouts: [], cta: "SHOP OLIVE OIL",
      alt: "Olive oil ad showing oil poured from a stoneware cruet over a finished dish",
    },
    {
      id: "food-beverage-08", cast: "chocolate", register: "in-situ", aspect: "4:5",
      // ⚠️ NO BAR IN ITS WRAPPER. The first run returned a part-wrapped bar
      // reading "ORIGIN & CO." — a wrapper exists to carry a name, so one in
      // frame gets one invented. Loose broken squares carry nothing.
      angle: { label: "The Friday square", hook: "Two loose broken squares on a saucer beside a coffee cup, no wrapper in frame", buyer_reason: "They eat chocolate they do not even enjoy", awareness: "problem_aware" },
      headline: "ONE SQUARE IS ENOUGH.", callouts: [], cta: "SHOP CHOCOLATE",
      alt: "Chocolate ad showing loose broken squares of dark chocolate beside a coffee cup",
    },
    {
      id: "food-beverage-09", cast: "bread", register: "problem moment", aspect: "4:5",
      angle: { label: "The supermarket loaf", hook: "Bread that squashes flat under a knife was never fermented", buyer_reason: "They have accepted bad bread as normal", awareness: "unaware" },
      headline: "IF IT SQUASHES, IT ISN'T BREAD.", callouts: [], cta: "ORDER A LOAF",
      alt: "Bakery ad showing a soft pale loaf compressing under a knife on a board",
    },
    {
      id: "food-beverage-10", cast: "coffee", register: "studio packshot", aspect: "1:1",
      angle: { label: "The grind range", hook: "Espresso to French press, ground to the setting you name", buyer_reason: "The wrong grind ruins good beans", awareness: "product_aware" },
      headline: "GROUND FOR YOUR MACHINE.", callouts: [], cta: "SHOP COFFEE",
      alt: "Coffee ad showing three grind textures side by side on a plain sweep",
    },
    {
      id: "food-beverage-11", cast: "oliveOil", register: "benefit stack", aspect: "4:5",
      angle: { label: "Single estate means traceable", hook: "One grove, one harvest date, pressed within hours", buyer_reason: "Blended oil hides its age and origin", awareness: "solution_aware" },
      headline: "ONE GROVE. ONE HARVEST.", callouts: ["PRESSED IN HOURS", "HARVEST DATED"], cta: "SHOP OLIVE OIL",
      alt: "Olive oil ad with green oil on a plate above short outcome lines",
    },
    {
      id: "food-beverage-12", cast: "chocolate", register: "benefit stack", aspect: "4:5",
      angle: { label: "Two ingredients", hook: "Cocoa and cane sugar, nothing else in it", buyer_reason: "They are reading labels and finding oils and emulsifiers", awareness: "solution_aware" },
      headline: "TWO INGREDIENTS.", callouts: ["NO PALM OIL", "NO EMULSIFIERS"], cta: "SHOP CHOCOLATE",
      alt: "Chocolate ad with a snapped dark bar above short outcome lines",
    },
    {
      id: "food-beverage-13", cast: "bread", register: "UGC", aspect: "1:1",
      angle: { label: "It arrived like this", hook: "Posted Monday, cut Tuesday, crust intact", buyer_reason: "They assume shipped bread arrives ruined", awareness: "problem_aware" },
      headline: "POSTED MONDAY.", callouts: [], cta: "ORDER A LOAF",
      alt: "Bakery ad with a handheld phone-camera feel showing a loaf just unwrapped on a counter",
    },
    {
      id: "food-beverage-14", cast: "coffee", register: "in-situ", aspect: "4:5",
      angle: { label: "The six o'clock kitchen", hook: "The part of the morning that is actually yours", buyer_reason: "They want one calm thing before the day starts", awareness: "unaware" },
      headline: "TEN MINUTES THAT ARE YOURS.", callouts: [], cta: "SHOP COFFEE",
      alt: "Coffee ad showing a pour-over set up on a quiet kitchen counter at dawn",
    },
    {
      id: "food-beverage-15", cast: "chocolate", register: "problem moment", aspect: "1:1",
      // ⚠️ SHARDS, NOT MOULDED FACES. The first run came back with an invented
      // maker's name embossed into the bar ("AUGUSTE") — a moulded face is where
      // chocolate carries its branding, so it is a lettering magnet in relief
      // rather than in ink. A broken shard shows the same bloom and has no face.
      angle: { label: "The chalky bar", hook: "A pale bloomed shard beside a glossy tempered one, both snapped edges facing camera", buyer_reason: "They blame the maker for a shipping problem", awareness: "product_aware" },
      headline: "WE SHIP IT COLD.", callouts: ["INSULATED IN SUMMER"], cta: "SHOP CHOCOLATE",
      alt: "Chocolate ad showing a pale bloomed chocolate shard beside a glossy tempered one",
    },
  ],
};
