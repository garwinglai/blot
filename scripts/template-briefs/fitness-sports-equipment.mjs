// Fitness & Sports Equipment — 15 templates across 4 invented businesses.
//
// ⚠️ CASTING: IRON, RUBBER, WEBBING AND CHALK ARE SAFE. What is not safe is
// anything with a fascia or a logo panel — a treadmill console, a branded shoe, a
// technical top with a chest mark, a machine's weight stack sticker. Those are
// the lettering magnets in casting.mjs and they invent a brand every time.
//
// One nuance specific to this industry: cast weights DO carry numbers, and a "24"
// on a kettlebell is a spec rather than a brand, so it is fine and often good —
// the number is the argument. What must stay out of frame is the maker's name
// beside it, which means shooting the bell from the handle side or in a group
// where no single face dominates.

const kettlebell = {
  product: { name: "Cast iron kettlebell", description: "A bare cast iron kettlebell with a wide machined handle, matte black" },
  business: {
    industry: "fitness equipment ecommerce",
    description: "Sells cast iron kettlebells and racks direct to consumers online",
    audience: "Adults 28 to 50 training at home in a garage or a spare room",
  },
  brand: { colors: ["#3A3A3A", "#D95D39", "#F3F1EC"] },
};

const mat = {
  product: { name: "Natural rubber mat", description: "A thick natural rubber training mat in slate, rolled and unrolled on a hard floor" },
  business: {
    industry: "fitness equipment ecommerce",
    description: "Sells training mats and floor protection direct to consumers online",
    audience: "Adults 25 to 55 training in a room they also live in",
  },
  brand: { colors: ["#42505A", "#E0A458", "#F5F4F0"] },
};

const bands = {
  product: { name: "Fabric resistance bands", description: "Woven fabric resistance bands in three tensions, coiled on a floor" },
  business: {
    industry: "fitness equipment ecommerce",
    description: "Sells resistance bands and mobility tools direct to consumers online",
    audience: "Adults 25 to 60 who travel and lose the routine when they do",
  },
  brand: { colors: ["#4C6B54", "#E4B363", "#F6F5F0"] },
};

const rings = {
  product: { name: "Wooden gymnastic rings", description: "Birch gymnastic rings on numbered webbing straps, hung from a beam" },
  business: {
    industry: "fitness equipment ecommerce",
    description: "Sells bodyweight training equipment direct to consumers online",
    audience: "Adults 25 to 45 with no space for a rack and no gym membership",
  },
  brand: { colors: ["#8A6A44", "#26241F", "#F7F4EC"] },
};

export const FITNESS_SPORTS_EQUIPMENT = {
  industry: "fitness_sports_equipment",
  label: "Fitness & Sports Equipment",
  businessType: "ecommerce",
  casts: { kettlebell, mat, bands, rings },
  templates: [
    {
      id: "fitness-sports-equipment-01", cast: "kettlebell", register: "payoff in use", aspect: "4:5",
      angle: { label: "Twenty minutes in the garage", hook: "One bell covers a full session with no setup", buyer_reason: "Getting to a gym is what kills the habit", awareness: "problem_aware" },
      headline: "NO COMMUTE. NO QUEUE.", callouts: ["ONE BELL, FULL SESSION"], cta: "SHOP KETTLEBELLS",
      alt: "Fitness ad showing someone swinging a cast iron kettlebell in a garage",
    },
    {
      id: "fitness-sports-equipment-02", cast: "mat", register: "problem moment", aspect: "1:1",
      angle: { label: "The downstairs neighbour", hook: "Thick rubber is the difference between training at 6am and not", buyer_reason: "They cannot drop anything without a complaint", awareness: "problem_aware" },
      headline: "TRAIN AT 6AM ANYWAY.", callouts: ["15MM RUBBER"], cta: "SHOP MATS",
      alt: "Fitness ad showing a weight set down quietly on a thick rubber mat in a flat",
    },
    {
      id: "fitness-sports-equipment-03", cast: "bands", register: "in-situ", aspect: "1:1",
      angle: { label: "It fits in the bag", hook: "Three tensions weigh less than a paperback", buyer_reason: "Travel is where their routine falls apart", awareness: "solution_aware" },
      headline: "LIGHTER THAN A BOOK.", callouts: [], cta: "SHOP BANDS",
      alt: "Fitness ad showing coiled fabric bands packed into the corner of a holdall",
    },
    {
      id: "fitness-sports-equipment-04", cast: "rings", register: "demo / proof", aspect: "4:5",
      // ⚠️ NAME THE RINGS AND THE LOAD, OR THE LOAD BECOMES THE SUBJECT. The first
      // run read "rated" as a spec to show and hung weight PLATES from the straps
      // instead of rings — then stamped a garbled "RATED LO" across them. Naming
      // the birch rings and the gripping hands puts the subject back.
      angle: { label: "It holds", hook: "Two hands gripping birch rings at full hang, the webbing straps taut above", buyer_reason: "They do not trust a strap over a beam", awareness: "problem_aware" },
      headline: "RATED TO 300KG.", callouts: ["NUMBERED STRAPS"], cta: "SHOP RINGS",
      alt: "Fitness ad showing hands gripping birch gymnastic rings at full hang from a beam",
    },
    {
      id: "fitness-sports-equipment-05", cast: "kettlebell", register: "studio packshot", aspect: "1:1",
      angle: { label: "The handle is the whole thing", hook: "A wide machined handle is what stops the bruised forearm", buyer_reason: "Cheap bells have a rough seam that tears skin", awareness: "product_aware" },
      headline: "NO SEAM. NO BRUISE.", callouts: [], cta: "SHOP KETTLEBELLS",
      alt: "Fitness ad showing a cast iron kettlebell alone on a seamless coloured sweep",
    },
    {
      id: "fitness-sports-equipment-06", cast: "mat", register: "benefit stack", aspect: "4:5",
      angle: { label: "What the mat protects", hook: "The floor, the joints, and the peace downstairs", buyer_reason: "They are training on a rug over floorboards", awareness: "unaware" },
      headline: "IT PROTECTS THREE THINGS.", callouts: ["FLOOR", "JOINTS"], cta: "SHOP MATS",
      alt: "Fitness ad with a rolled rubber mat above short outcome lines",
    },
    {
      id: "fitness-sports-equipment-07", cast: "bands", register: "payoff in use", aspect: "4:5",
      angle: { label: "The hotel room session", hook: "A full session in the space between the bed and the wall", buyer_reason: "Hotel gyms are two machines and a broken bike", awareness: "problem_aware" },
      headline: "THE SPACE BY THE BED IS ENOUGH.", callouts: [], cta: "SHOP BANDS",
      alt: "Fitness ad showing someone using a resistance band in a narrow hotel room",
    },
    {
      id: "fitness-sports-equipment-08", cast: "rings", register: "in-situ", aspect: "1:1",
      angle: { label: "Hung and forgotten", hook: "They stay up in a doorway and take no floor at all", buyer_reason: "There is no room for a rack", awareness: "solution_aware" },
      headline: "ZERO FLOOR SPACE.", callouts: [], cta: "SHOP RINGS",
      alt: "Fitness ad showing wooden rings hanging in a doorway of a small flat",
    },
    {
      id: "fitness-sports-equipment-09", cast: "kettlebell", register: "benefit stack", aspect: "4:5",
      // ⚠️ THE HANDLE SIDE, NOT THE BELL FACE. The header allows cast weight
      // NUMBERS and it was right that they read as spec — but the first run set
      // "IRON FORGE" above the number on every bell, because the flat face is
      // where a maker's mark goes. Turning the bells handle-on keeps the numbers
      // and loses the face.
      angle: { label: "Why bare iron", hook: "Three bare cast iron bells stacked handle-on, the machined handles toward camera", buyer_reason: "Coated bells peel within a year", awareness: "product_aware" },
      headline: "NOTHING TO PEEL.", callouts: ["BARE CAST IRON", "STACKS FLAT"], cta: "SHOP KETTLEBELLS",
      alt: "Fitness ad with a kettlebell above short outcome lines",
    },
    {
      id: "fitness-sports-equipment-10", cast: "mat", register: "demo / proof", aspect: "1:1",
      angle: { label: "The drop test", hook: "A bell dropped from waist height leaves no mark", buyer_reason: "They have already dented a floor once", awareness: "problem_aware" },
      headline: "DROPPED. NO DENT.", callouts: [], cta: "SHOP MATS",
      alt: "Fitness ad showing a kettlebell landing on a rubber mat with the floor beneath unmarked",
    },
    {
      id: "fitness-sports-equipment-11", cast: "bands", register: "studio packshot", aspect: "1:1",
      angle: { label: "Three tensions", hook: "Light, medium and heavy, and the fabric does not roll", buyer_reason: "Rubber bands roll up the leg and pinch", awareness: "solution_aware" },
      headline: "FABRIC. IT DOESN'T ROLL.", callouts: [], cta: "SHOP BANDS",
      alt: "Fitness ad showing three fabric bands laid out on a plain coloured sweep",
    },
    {
      id: "fitness-sports-equipment-12", cast: "rings", register: "benefit stack", aspect: "4:5",
      angle: { label: "What birch gives you", hook: "Grip that holds when your hands are wet", buyer_reason: "Plastic rings get slippery halfway through", awareness: "product_aware" },
      headline: "GRIP WHEN YOU'RE SWEATING.", callouts: ["BIRCH", "NUMBERED STRAPS"], cta: "SHOP RINGS",
      alt: "Fitness ad with wooden rings above short outcome lines",
    },
    {
      id: "fitness-sports-equipment-13", cast: "kettlebell", register: "UGC", aspect: "4:5",
      angle: { label: "Two years in the garage", hook: "Left on a damp concrete floor and still clean", buyer_reason: "They expect iron in a garage to rust", awareness: "unaware" },
      headline: "TWO YEARS. NO RUST.", callouts: [], cta: "SHOP KETTLEBELLS",
      alt: "Fitness ad with a handheld phone-camera feel showing a kettlebell on a garage floor",
    },
    {
      id: "fitness-sports-equipment-14", cast: "mat", register: "in-situ", aspect: "4:5",
      angle: { label: "It rolls away", hook: "The room goes back to being a living room in ten seconds", buyer_reason: "They train where they also eat", awareness: "solution_aware" },
      headline: "TEN SECONDS TO PUT AWAY.", callouts: [], cta: "SHOP MATS",
      alt: "Fitness ad showing a rubber mat half rolled against the wall of a living room",
    },
    {
      id: "fitness-sports-equipment-15", cast: "bands", register: "problem moment", aspect: "4:5",
      angle: { label: "Week one back", hook: "Going straight back to heavy is what re-injures a shoulder", buyer_reason: "They restart at the weight they stopped at", awareness: "unaware" },
      headline: "DON'T START WHERE YOU STOPPED.", callouts: [], cta: "SHOP BANDS",
      alt: "Fitness ad showing a shoulder being warmed up with a light resistance band",
    },
  ],
};
