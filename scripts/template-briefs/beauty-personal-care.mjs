// Beauty & Personal Care — 15 templates across 4 invented businesses.
//
// ⚠️ THE HARDEST INDUSTRY IN THE LIBRARY FOR THE CASTING LAW, and the one that
// broke the landing gallery. project_landing_gallery's skincare tile came back
// with an invented company printed on the serum bottle, twice, and the fix there
// was to drop skincare entirely and shoot bedding instead. A library organised BY
// INDUSTRY cannot do that — this category is the point of the category.
//
// So the fix is the second half of casting.mjs: when the subject is a branded
// object, frame past the badge. A tube, a jar, a pump bottle and a carton are all
// lettering magnets. The product's EFFECT is not:
//
//   safe   skin, hands, hair, water, steam, a bar of soap, clay, a wooden comb,
//          a linen towel, the cream itself on a fingertip, a wet stone basin
//   unsafe a serum bottle, a tube, a pump, a jar with a lid, a carton, a sachet
//
// Every hero below is either the effect on skin and hair, or an unwrapped solid.
// None of them needs writing on it to read as what it is. This also happens to be
// better advertising — a result is a stronger argument than a container.

const soap = {
  product: { name: "Cleansing bar", description: "An unwrapped olive-oil cleansing bar, cream coloured, softened at the edges from use" },
  business: {
    industry: "skincare ecommerce",
    description: "Sells solid cleansers and body care direct to consumers online",
    audience: "Adults 25 to 50 with reactive skin who have tried most things",
  },
  brand: { colors: ["#C4A484", "#33302A", "#F8F4ED"] },
};

const balm = {
  product: { name: "Barrier balm", description: "A rich occlusive balm, shown as a warmed smear on a fingertip rather than in a container" },
  business: {
    industry: "skincare ecommerce",
    description: "Sells barrier repair skincare direct to consumers online",
    audience: "Adults 25 to 55 with dry, tight, over-exfoliated skin",
  },
  brand: { colors: ["#7D9A96", "#26241F", "#FAF7F1"] },
};

const clay = {
  product: { name: "Clay mask", description: "A grey-green clay mask, shown mixed in a stone bowl and drying on skin" },
  business: {
    industry: "skincare ecommerce",
    description: "Sells clay and mineral treatments direct to consumers online",
    audience: "Adults 22 to 45 with congested skin in humid cities",
  },
  brand: { colors: ["#8A8B6C", "#2A2823", "#F5F2E9"] },
};

const hair = {
  product: { name: "Scalp oil", description: "A light scalp oil, shown as shine and separation in washed hair rather than in a bottle" },
  business: {
    industry: "hair care ecommerce",
    description: "Sells scalp and hair care direct to consumers online",
    audience: "Adults 25 to 50 with a dry, itchy scalp and fine hair",
  },
  brand: { colors: ["#6B4F3A", "#1F1D1A", "#F7F3EB"] },
};

export const BEAUTY_PERSONAL_CARE = {
  industry: "beauty_personal_care",
  label: "Beauty & Personal Care",
  businessType: "ecommerce",
  casts: { soap, balm, clay, hair },
  templates: [
    {
      id: "beauty-personal-care-01", cast: "balm", register: "payoff in use", aspect: "4:5",
      angle: { label: "The morning after", hook: "Skin that stops feeling tight before you have finished getting dressed", buyer_reason: "Their face feels stripped after every wash", awareness: "problem_aware" },
      headline: "NO TIGHTNESS BY 8AM.", callouts: ["BARRIER REPAIR"], cta: "SHOP SKINCARE",
      alt: "Skincare ad showing balm being pressed into cheek skin in morning light",
    },
    {
      id: "beauty-personal-care-02", cast: "soap", register: "studio packshot", aspect: "1:1",
      angle: { label: "Four ingredients", hook: "Olive oil, water, lye and time", buyer_reason: "They cannot pronounce what is in their cleanser", awareness: "solution_aware" },
      headline: "FOUR INGREDIENTS.", callouts: [], cta: "SHOP CLEANSERS",
      alt: "Skincare ad showing an unwrapped cleansing bar alone on a seamless coloured sweep",
    },
    {
      id: "beauty-personal-care-03", cast: "clay", register: "demo / proof", aspect: "4:5",
      angle: { label: "You can see it working", hook: "The clay lightens as it draws, so you know when it is done", buyer_reason: "They never know how long to leave a mask on", awareness: "problem_aware" },
      headline: "IT TELLS YOU WHEN.", callouts: ["DRIES LIGHTER"], cta: "SHOP MASKS",
      alt: "Skincare ad showing a clay mask drying and lightening across a cheek",
    },
    {
      id: "beauty-personal-care-04", cast: "hair", register: "before / after", aspect: "1:1",
      angle: { label: "Flat against washed", hook: "The same hair, oiled at the scalp and not", buyer_reason: "They have been told oil weighs fine hair down", awareness: "unaware" },
      headline: "FINE HAIR. STILL LIFTS.", callouts: [], cta: "SHOP HAIR CARE",
      alt: "Hair care ad showing the same fine hair dull on one side and separated with shine on the other",
    },
    {
      id: "beauty-personal-care-05", cast: "balm", register: "problem moment", aspect: "4:5",
      angle: { label: "The winter face", hook: "Cold outside and dry air inside is what cracks a cheek", buyer_reason: "They blame their skin rather than the season", awareness: "unaware" },
      headline: "IT'S THE RADIATOR.", callouts: [], cta: "SHOP SKINCARE",
      alt: "Skincare ad showing dry, flaking cheek skin in cold window light",
    },
    {
      id: "beauty-personal-care-06", cast: "soap", register: "in-situ", aspect: "1:1",
      angle: { label: "It lives by the sink", hook: "No pump, no plastic, and it lasts about three months", buyer_reason: "They are trying to cut bathroom plastic", awareness: "solution_aware" },
      headline: "THREE MONTHS. NO PLASTIC.", callouts: [], cta: "SHOP CLEANSERS",
      alt: "Skincare ad showing a cleansing bar resting on a stone dish beside a basin",
    },
    {
      id: "beauty-personal-care-07", cast: "clay", register: "benefit stack", aspect: "1:1",
      angle: { label: "What the minerals do", hook: "Draws oil, calms redness, and does not strip the barrier", buyer_reason: "Every mask they try leaves them red", awareness: "problem_aware" },
      headline: "IT DRAWS. IT DOESN'T STRIP.", callouts: ["NO REDNESS", "WEEKLY, NOT DAILY"], cta: "SHOP MASKS",
      alt: "Skincare ad with clay in a stone bowl above short outcome lines",
    },
    {
      id: "beauty-personal-care-08", cast: "hair", register: "payoff in use", aspect: "4:5",
      angle: { label: "Stopping the scratch", hook: "An itchy scalp settles within a wash or two", buyer_reason: "They are scratching at their desk and hoping nobody notices", awareness: "problem_aware" },
      headline: "STOP SCRATCHING.", callouts: [], cta: "SHOP HAIR CARE",
      alt: "Hair care ad showing fingers working oil into a scalp at a parting",
    },
    {
      id: "beauty-personal-care-09", cast: "balm", register: "UGC", aspect: "4:5",
      angle: { label: "Six weeks of it", hook: "The patch on the chin that never healed, healed", buyer_reason: "They have given up on things working", awareness: "product_aware" },
      headline: "SIX WEEKS.", callouts: [], cta: "SHOP SKINCARE",
      alt: "Skincare ad with a handheld phone-camera feel showing a close-up of calm chin skin",
    },
    {
      id: "beauty-personal-care-10", cast: "soap", register: "demo / proof", aspect: "4:5",
      angle: { label: "The lather test", hook: "It lathers in hard water, which most solid cleansers do not", buyer_reason: "Their last bar left a film", awareness: "solution_aware" },
      headline: "IT LATHERS IN HARD WATER.", callouts: [], cta: "SHOP CLEANSERS",
      alt: "Skincare ad showing dense lather worked between wet hands over a basin",
    },
    {
      id: "beauty-personal-care-11", cast: "clay", register: "in-situ", aspect: "4:5",
      angle: { label: "Sunday night", hook: "Twenty minutes, once a week, and that is the whole routine", buyer_reason: "They will not keep up a ten step routine", awareness: "solution_aware" },
      headline: "ONCE A WEEK.", callouts: ["20 MINUTES"], cta: "SHOP MASKS",
      alt: "Skincare ad showing a stone bowl of mixed clay on a bathroom shelf in warm light",
    },
    {
      id: "beauty-personal-care-12", cast: "hair", register: "benefit stack", aspect: "1:1",
      angle: { label: "What it is not", hook: "No silicones, no heavy butters, nothing that needs two washes out", buyer_reason: "Oils have always meant a greasy second day", awareness: "problem_aware" },
      headline: "WASHES OUT ONCE.", callouts: ["NO SILICONES", "NO BUILD UP"], cta: "SHOP HAIR CARE",
      alt: "Hair care ad showing hair with visible shine above short outcome lines",
    },
    {
      id: "beauty-personal-care-13", cast: "balm", register: "studio packshot", aspect: "1:1",
      angle: { label: "The texture", hook: "Thick enough to sit on the surface where it is needed", buyer_reason: "Thin lotions vanish and do nothing", awareness: "product_aware" },
      headline: "IT STAYS PUT.", callouts: [], cta: "SHOP SKINCARE",
      alt: "Skincare ad showing a warmed smear of balm on a fingertip against a plain sweep",
    },
    {
      id: "beauty-personal-care-14", cast: "soap", register: "UGC", aspect: "1:1",
      angle: { label: "Down to the sliver", hook: "Still going in month three", buyer_reason: "They assume a bar will melt away in a fortnight", awareness: "unaware" },
      headline: "MONTH THREE.", callouts: [], cta: "SHOP CLEANSERS",
      alt: "Skincare ad with a handheld phone-camera feel showing a well-used cleansing bar on a dish",
    },
    {
      id: "beauty-personal-care-15", cast: "clay", register: "problem moment", aspect: "4:5",
      angle: { label: "The humid city face", hook: "Congestion along the jaw is a humidity problem, not a hygiene one", buyer_reason: "They are washing more and getting worse", awareness: "unaware" },
      headline: "WASHING MORE ISN'T WORKING.", callouts: [], cta: "SHOP MASKS",
      alt: "Skincare ad showing congested jaw skin in humid, close bathroom light",
    },
  ],
};
