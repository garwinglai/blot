// Home & Living — 15 templates across 4 invented businesses.
//
// ⚠️ CASTING RULE FOR THIS INDUSTRY: nothing here carries printed branding, and
// that is not a style preference. project_landing_gallery records the failure —
// a product shot gets a label because bottles have labels, and if the brief
// supplies no company name the image model writes one. Removing `business.name`
// did not help; the rerun invented a different company. Naming the prohibition
// summons it, so asking for an unbranded object is worse than saying nothing.
//
// The fix is casting. Stoneware, linen, wool and a ceramic lamp all read as
// themselves with no writing on them, and all four came back clean in the
// gallery's own run. Do not add a cast whose hero object needs a label to be
// recognisable (a cleaning spray, a candle in a printed jar, a boxed appliance).
//
// The four casts also exist so the grid does not read as one brand's catalog:
// fifteen frames of the same dinner set is a lookbook, and an owner scanning for
// "an ad shaped like mine" needs range.

const stoneware = {
  product: {
    name: "Stoneware dinner set",
    description: "Hand-thrown speckled stoneware plates and bowls in a matte oatmeal glaze",
  },
  business: {
    industry: "home goods ecommerce",
    description: "Sells hand-thrown stoneware tableware direct to consumers online",
    audience: "Adults 28 to 55 furnishing a first real home, who cook most nights",
  },
  brand: { colors: ["#C7BBA6", "#2F2A24", "#F5F1E9"] },
};

const linen = {
  product: {
    name: "Linen bedding set",
    description: "A stonewashed French linen duvet cover and pillowcases in clay",
  },
  business: {
    industry: "home goods ecommerce",
    description: "Sells washed linen bedding direct to consumers online",
    audience: "Adults 30 to 50 who sleep hot and have never owned good sheets",
  },
  brand: { colors: ["#B08968", "#33302B", "#F2EDE4"] },
};

const lamp = {
  product: {
    name: "Ceramic table lamp",
    description: "A round ceramic table lamp in cream with a natural linen drum shade",
  },
  business: {
    industry: "home goods ecommerce",
    description: "Sells lighting and small furniture direct to consumers online",
    audience: "Adults 30 to 55 in rentals who cannot change the ceiling fixtures",
  },
  brand: { colors: ["#8A9A8B", "#26251F", "#FAF7F0"] },
};

const rug = {
  product: {
    name: "Wool area rug",
    description: "A hand-knotted wool rug in undyed ivory with a low charcoal grid",
  },
  business: {
    industry: "home goods ecommerce",
    description: "Sells hand-knotted wool rugs direct to consumers online",
    audience: "Adults 30 to 60 with hard floors, kids and a dog",
  },
  brand: { colors: ["#5B6B73", "#211F1C", "#F0EBE1"] },
};

export const HOME_LIVING = {
  industry: "home_living",
  label: "Home & Living",
  businessType: "ecommerce",
  casts: { stoneware, linen, lamp, rug },
  templates: [
    {
      id: "home-living-01", cast: "linen", register: "payoff in use", aspect: "4:5",
      angle: {
        label: "The reason you sleep through",
        hook: "Linen breathes, so you stop kicking the duvet off at 3am",
        buyer_reason: "They wake up too warm and blame the room",
        awareness: "problem_aware",
      },
      headline: "COOL AT 3AM.", callouts: ["FRENCH LINEN", "SOFTENS EACH WASH"], cta: "SHOP BEDDING",
      alt: "Bedding ad showing someone asleep under a linen duvet in early light",
    },
    {
      id: "home-living-02", cast: "stoneware", register: "in-situ", aspect: "1:1",
      angle: {
        label: "Made to be used",
        hook: "Dishwasher safe, oven safe, and it still looks handmade",
        buyer_reason: "They own nice plates they are afraid to use",
        awareness: "solution_aware",
      },
      headline: "USE THE GOOD PLATES.", callouts: ["DISHWASHER SAFE", "OVEN TO TABLE"], cta: "SHOP TABLEWARE",
      alt: "Stoneware ad showing plates stacked on a kitchen counter in daylight",
    },
    {
      id: "home-living-03", cast: "lamp", register: "problem moment", aspect: "4:5",
      angle: {
        label: "The overhead light problem",
        hook: "One warm lamp does what the ceiling light never will",
        buyer_reason: "Their rental has a single cold fixture in every room",
        awareness: "problem_aware",
      },
      headline: "RENTAL LIGHTING, FIXED.", callouts: ["NO WIRING", "WARM DIMMABLE"], cta: "SHOP LAMPS",
      alt: "Lamp ad contrasting a room under harsh ceiling light with the same room lit by a table lamp",
    },
    {
      id: "home-living-04", cast: "rug", register: "demo / proof", aspect: "4:5",
      angle: {
        label: "It survives the dog",
        hook: "Undyed wool hides what a light rug shows",
        buyer_reason: "Their last rug was ruined inside a year",
        awareness: "problem_aware",
      },
      headline: "SPILLS. MUD. PAWS.", callouts: ["HAND KNOTTED WOOL", "SPOT CLEAN"], cta: "SHOP RUGS",
      alt: "Rug ad showing water beading on wool pile beside a dog's paws",
    },
    {
      id: "home-living-05", cast: "stoneware", register: "benefit stack", aspect: "1:1",
      angle: {
        label: "Why this costs what it costs",
        hook: "Thrown by hand, fired twice, and replaced free if it chips",
        buyer_reason: "They cannot tell handmade from a factory copy at a glance",
        awareness: "product_aware",
      },
      // ⚠️ NEVER PUT A COUNT IN A HEADLINE. This read "FOUR REASONS IT LASTS." and
      // the frame came back with two callouts set, so the ad promised four and
      // showed two. How many callouts survive is the art director's composition
      // call, not the brief's — a headline that depends on the count is a headline
      // that can be made false by a layout decision.
      // ⚠️ SHORT, BECAUSE A LONG HEADLINE GOT SET SIDEWAYS TWICE. Both runs of the
      // longer line put it in a narrow vertical panel down the right edge, rotated
      // ninety degrees — legible in a contact sheet and unreadable in a feed. A
      // headline short enough to sit horizontally in a side panel cannot be turned.
      headline: "BUILT TO BE USED.",
      callouts: ["THROWN BY HAND", "TWICE FIRED"], cta: "SHOP THE SET",
      alt: "Stoneware ad with the dinner set across the top and short outcome lines beneath",
    },
    {
      id: "home-living-06", cast: "linen", register: "UGC", aspect: "4:5",
      angle: {
        label: "Week one versus year three",
        hook: "It gets softer every wash instead of pilling",
        buyer_reason: "Every set they have bought went rough by month four",
        awareness: "problem_aware",
      },
      headline: "THREE YEARS IN.", callouts: ["STILL SOFT"], cta: "SEE THE LINEN",
      alt: "Bedding ad with a handheld phone-camera feel showing rumpled linen sheets",
    },
    {
      id: "home-living-07", cast: "lamp", register: "in-situ", aspect: "1:1",
      angle: {
        label: "The corner that was dead",
        hook: "The chair nobody sat in becomes the seat everyone wants",
        buyer_reason: "They have a room that never feels finished",
        awareness: "unaware",
      },
      headline: "THE CORNER, FINISHED.", callouts: [], cta: "SHOP LIGHTING",
      alt: "Lamp ad showing a ceramic lamp lighting a reading chair in a corner",
    },
    {
      id: "home-living-08", cast: "rug", register: "before / after", aspect: "1:1",
      angle: {
        label: "Same room, warmer",
        hook: "Hard floors stop echoing the moment wool goes down",
        buyer_reason: "Their living room sounds and feels cold",
        awareness: "problem_aware",
      },
      headline: "SAME ROOM. WARMER.", callouts: [], cta: "SHOP RUGS",
      alt: "Rug ad showing the same living room with bare floorboards and with a wool rug down",
    },
    {
      id: "home-living-09", cast: "stoneware", register: "payoff in use", aspect: "4:5",
      angle: {
        label: "Straight from the oven",
        hook: "The dish you baked in is the dish you serve in",
        buyer_reason: "They are tired of transferring food between vessels",
        awareness: "solution_aware",
      },
      headline: "OVEN TO TABLE.", callouts: ["500F SAFE"], cta: "SHOP TABLEWARE",
      alt: "Stoneware ad showing hands setting a hot baking dish onto a wooden table",
    },
    {
      id: "home-living-10", cast: "linen", register: "studio packshot", aspect: "1:1",
      angle: {
        label: "The colour range",
        hook: "Nine washed colours, none of them harsh",
        buyer_reason: "They cannot picture the shade against their walls",
        awareness: "product_aware",
      },
      headline: "NINE WASHED SHADES.", callouts: [], cta: "SEE ALL COLOURS",
      alt: "Bedding ad showing folded linen in a row of muted colours on a seamless sweep",
    },
    {
      id: "home-living-11", cast: "lamp", register: "benefit stack", aspect: "4:5",
      angle: {
        label: "What a renter can change",
        hook: "Plugs into the wall, no landlord conversation",
        buyer_reason: "They assume better lighting means an electrician",
        awareness: "unaware",
      },
      headline: "THREE THINGS YOU CAN CHANGE.",
      callouts: ["PLUG IN", "TAKE IT WITH YOU"], cta: "SHOP LAMPS",
      alt: "Lamp ad with the lamp across the top and three short outcome lines below",
    },
    {
      id: "home-living-12", cast: "rug", register: "in-situ", aspect: "4:5",
      angle: {
        label: "Under the whole table",
        hook: "Sized so the back chair legs stay on the rug",
        buyer_reason: "They bought a rug too small and it looks wrong",
        awareness: "problem_aware",
      },
      headline: "BUY THE BIGGER ONE.", callouts: ["FIVE SIZES"], cta: "SIZE GUIDE",
      alt: "Rug ad showing a dining table and chairs sitting fully on a wool rug",
    },
    {
      id: "home-living-13", cast: "stoneware", register: "UGC", aspect: "1:1",
      angle: {
        label: "The everyday stack",
        hook: "Six months of daily use and not a chip",
        buyer_reason: "They expect handmade to mean fragile",
        awareness: "problem_aware",
      },
      headline: "SIX MONTHS DAILY.", callouts: ["NO CHIPS"], cta: "SHOP TABLEWARE",
      alt: "Stoneware ad with a handheld phone-camera feel showing plates draining by a sink",
    },
    {
      id: "home-living-14", cast: "linen", register: "demo / proof", aspect: "4:5",
      angle: {
        label: "The breathability test",
        hook: "Air moves through linen in a way cotton does not",
        buyer_reason: "They have been told linen is cooler and do not believe it",
        awareness: "solution_aware",
      },
      headline: "AIR GOES THROUGH IT.", callouts: [], cta: "SHOP BEDDING",
      alt: "Bedding ad showing light and air passing through a held-up sheet of linen",
    },
    {
      id: "home-living-15", cast: "rug", register: "before / after", aspect: "4:5",
      angle: {
        label: "One year apart",
        hook: "The pile springs back where a synthetic rug stays flat",
        buyer_reason: "Their traffic path is visibly worn",
        awareness: "product_aware",
      },
      headline: "ONE YEAR APART.", callouts: [], cta: "SHOP RUGS",
      alt: "Rug ad showing a worn synthetic pile beside wool that has kept its texture",
    },
  ],
};
