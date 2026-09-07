// Fashion & Apparel — 15 templates across 4 invented businesses.
//
// ⚠️ CASTING: knitwear, denim, leather and wool carry no printing, so they are
// safe heroes (see casting.mjs). What is NOT safe in this industry is a graphic
// tee, a sneaker, a cap or a sports jersey — every one of those has a logo as
// part of what it IS, and the model will invent one. Nothing here is cast on a
// garment whose design depends on a mark.

const knit = {
  product: { name: "Merino crewneck", description: "A fine-gauge merino wool crewneck in oatmeal, ribbed cuffs and hem" },
  business: {
    industry: "womens clothing ecommerce",
    description: "Sells merino and cotton knitwear direct to consumers online",
    audience: "Women 30 to 55 building a small wardrobe of things that last",
  },
  brand: { colors: ["#A8998A", "#2B2723", "#F6F2EA"] },
};

const denim = {
  product: { name: "Rigid denim jeans", description: "A high-rise straight-leg jean in rigid indigo selvedge denim" },
  business: {
    industry: "clothing ecommerce",
    description: "Sells raw and rigid denim direct to consumers online",
    audience: "Adults 25 to 45 who have given up on stretch denim losing its shape",
  },
  brand: { colors: ["#2C3E50", "#C8963E", "#F4F1EA"] },
};

const coat = {
  product: { name: "Wool overcoat", description: "A double-faced wool overcoat in charcoal, unlined, raw-edge seams" },
  business: {
    industry: "clothing ecommerce",
    description: "Sells outerwear direct to consumers online",
    audience: "Adults 30 to 60 replacing a coat they have worn for a decade",
  },
  brand: { colors: ["#3A3A3A", "#B5651D", "#F2EFE9"] },
};

const leather = {
  product: { name: "Leather tote", description: "A structured vegetable-tanned leather tote in tan, unlined, brass hardware" },
  business: {
    industry: "accessories ecommerce",
    description: "Sells leather bags and small goods direct to consumers online",
    audience: "Adults 28 to 55 who carry a laptop and hate looking like they do",
  },
  brand: { colors: ["#9C6644", "#2E2A26", "#F7F3EC"] },
};

export const FASHION_APPAREL = {
  industry: "fashion_apparel",
  label: "Fashion & Apparel",
  businessType: "ecommerce",
  casts: { knit, denim, coat, leather },
  templates: [
    {
      id: "fashion-apparel-01", cast: "knit", register: "payoff in use", aspect: "4:5",
      angle: { label: "The one you reach for", hook: "Merino regulates, so one layer covers a cold morning and a warm office", buyer_reason: "They over-dress and spend the day too hot", awareness: "problem_aware" },
      headline: "ONE LAYER, ALL DAY.", callouts: ["FINE MERINO", "NO PILLING"], cta: "SHOP KNITWEAR",
      alt: "Knitwear ad showing someone wearing a merino crewneck walking in morning light",
    },
    {
      id: "fashion-apparel-02", cast: "denim", register: "demo / proof", aspect: "1:1",
      angle: { label: "It holds its shape", hook: "Rigid denim keeps the leg it had on day one", buyer_reason: "Their jeans bag out at the knee by lunchtime", awareness: "problem_aware" },
      headline: "NO KNEE BAGS.", callouts: ["RIGID DENIM"], cta: "SHOP DENIM",
      alt: "Denim ad showing the straight leg of a rigid jean holding its shape mid-stride",
    },
    {
      id: "fashion-apparel-03", cast: "coat", register: "in-situ", aspect: "4:5",
      angle: { label: "Built for the walk", hook: "Double-faced wool means no lining to tear out", buyer_reason: "Their last coat failed at the lining first", awareness: "solution_aware" },
      headline: "NOTHING INSIDE TO RIP.", callouts: ["DOUBLE FACED WOOL"], cta: "SHOP COATS",
      alt: "Coat ad showing a charcoal wool overcoat hung by a doorway in low winter light",
    },
    {
      id: "fashion-apparel-04", cast: "leather", register: "problem moment", aspect: "4:5",
      angle: { label: "The bag that fits the laptop", hook: "A fifteen inch laptop goes flat against the back, not diagonally", buyer_reason: "Their tote makes a laptop look like a brick", awareness: "problem_aware" },
      headline: "IT LIES FLAT.", callouts: ["FITS 15 INCH"], cta: "SHOP BAGS",
      alt: "Bag ad showing a laptop sliding flat into a structured leather tote",
    },
    {
      id: "fashion-apparel-05", cast: "knit", register: "benefit stack", aspect: "1:1",
      angle: { label: "Why merino costs more", hook: "Finer fibre, tighter gauge, and it does not need washing every wear", buyer_reason: "They cannot see what they are paying for", awareness: "product_aware" },
      headline: "WHAT THE PRICE BUYS.", callouts: ["18.5 MICRON", "AIR IT, DON'T WASH IT"], cta: "SHOP KNITWEAR",
      alt: "Knitwear ad with a folded merino crewneck above short outcome lines",
    },
    {
      id: "fashion-apparel-06", cast: "denim", register: "in-situ", aspect: "4:5",
      angle: { label: "The fade you earn", hook: "Raw denim takes the shape of the person wearing it", buyer_reason: "They want jeans that look like theirs, not everyone's", awareness: "unaware" },
      headline: "IT BECOMES YOURS.", callouts: [], cta: "SHOP DENIM",
      alt: "Denim ad showing a worn indigo jean folded over a wooden chair",
    },
    {
      id: "fashion-apparel-07", cast: "leather", register: "studio packshot", aspect: "1:1",
      angle: { label: "The leather itself", hook: "Vegetable tanned, so it darkens instead of cracking", buyer_reason: "They have owned a bag that peeled", awareness: "solution_aware" },
      headline: "IT DARKENS. IT DOESN'T PEEL.", callouts: [], cta: "SHOP BAGS",
      alt: "Bag ad showing a tan leather tote alone on a seamless coloured sweep",
    },
    {
      id: "fashion-apparel-08", cast: "coat", register: "payoff in use", aspect: "1:1",
      angle: { label: "Warm without bulk", hook: "It is warm at the bus stop and not absurd indoors", buyer_reason: "Their warm coat is too much for a mild day", awareness: "problem_aware" },
      headline: "WARM. NOT BULKY.", callouts: [], cta: "SHOP COATS",
      alt: "Coat ad showing someone in a wool overcoat waiting on a cold street",
    },
    {
      id: "fashion-apparel-09", cast: "knit", register: "UGC", aspect: "4:5",
      angle: { label: "Two winters in", hook: "No bobbling on the sleeves where every other jumper goes first", buyer_reason: "Their knitwear pills by February", awareness: "problem_aware" },
      headline: "TWO WINTERS. NO BOBBLES.", callouts: [], cta: "SHOP KNITWEAR",
      alt: "Knitwear ad with a handheld phone-camera feel showing a close sleeve on a merino jumper",
    },
    {
      id: "fashion-apparel-10", cast: "denim", register: "benefit stack", aspect: "4:5",
      angle: { label: "The fit spec", hook: "High rise, straight leg, no stretch, four inseams", buyer_reason: "They cannot tell from a photo whether it will fit", awareness: "product_aware" },
      headline: "THE SPEC, IN FULL.", callouts: ["HIGH RISE", "FOUR INSEAMS"], cta: "FIND YOUR FIT",
      alt: "Denim ad with the jean across the top and short spec lines beneath",
    },
    {
      id: "fashion-apparel-11", cast: "leather", register: "payoff in use", aspect: "4:5",
      angle: { label: "Carried, not displayed", hook: "It carries a laptop, a lunch and a coat without sagging", buyer_reason: "They are tired of a tote that collapses", awareness: "solution_aware" },
      headline: "IT DOESN'T SAG.", callouts: ["STRUCTURED BASE"], cta: "SHOP BAGS",
      alt: "Bag ad showing a leather tote carried on a shoulder, full and holding its shape",
    },
    {
      id: "fashion-apparel-12", cast: "coat", register: "studio packshot", aspect: "1:1",
      angle: { label: "The seam that shows the make", hook: "Raw-edge seams only work if the wool is cut right", buyer_reason: "They judge quality on details they cannot name", awareness: "unaware" },
      headline: "LOOK AT THE SEAM.", callouts: [], cta: "SHOP COATS",
      alt: "Coat ad showing a charcoal wool overcoat alone on a seamless sweep",
    },
    {
      id: "fashion-apparel-13", cast: "knit", register: "in-situ", aspect: "1:1",
      angle: { label: "Folded, not hung", hook: "Knitwear that keeps its shoulder when it is stored flat", buyer_reason: "Their jumpers have hanger bumps", awareness: "problem_aware" },
      headline: "NO HANGER BUMPS.", callouts: [], cta: "SHOP KNITWEAR",
      alt: "Knitwear ad showing merino jumpers folded on an open wooden shelf",
    },
    {
      id: "fashion-apparel-14", cast: "denim", register: "before / after", aspect: "4:5",
      angle: { label: "New against a year worn", hook: "The same jean at week one and at month twelve", buyer_reason: "They want to know how it ages before they buy", awareness: "product_aware" },
      headline: "WEEK ONE. MONTH TWELVE.", callouts: [], cta: "SHOP DENIM",
      alt: "Denim ad showing a new indigo jean beside the same jean faded from a year of wear",
    },
    {
      id: "fashion-apparel-15", cast: "leather", register: "before / after", aspect: "1:1",
      angle: { label: "How the tan turns", hook: "Vegetable-tanned leather goes darker and richer with use", buyer_reason: "They assume light leather will just look dirty", awareness: "unaware" },
      headline: "IT GETS BETTER.", callouts: [], cta: "SHOP BAGS",
      alt: "Bag ad showing a pale new leather tote beside the same tote darkened with age",
    },
  ],
};
