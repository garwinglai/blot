// Home Services — 15 templates across 4 invented local businesses.
//
// ⚠️ CASTING RULE FOR SERVICES: the branding trap is not a bottle label here, it
// is a SIGNWRITTEN VAN. Same mechanism as the product case in home-living.mjs — a
// van in frame gets a company name painted down the side because vans have
// company names, and the model writes one if the brief does not. Embroidered
// polo shirts, yard signs and shop fascias do the same thing.
//
// So this industry casts the WORK: hands, tools, the unit being serviced, the
// finished room. No vehicles, no uniforms with chest logos, no premises signage.
// That is also the stronger ad — "the work being done" is the first register on
// the local-service menu because a homeowner is buying competence, not livery.
//
// ⚠️ NO PRACTITIONER'S FACE IS THE HERO. FORBIDDEN_REGISTERS drops "the person",
// and the reason applies to the staging too: a generated tradesperson presented
// as somebody's plumber is a person who does not exist. Hands, forearms and
// over-the-shoulder framing are untouched by this and carry every shot here.
//
// ⚠️ "big type" WANTS A PROOF AND MUST NOT BE GIVEN A FAKE ONE. The register's
// own text says to add years in business, streets served or a real rating when
// they exist and to never invent that proof. No invented business has any, so
// these three templates run on the claim alone — which the register explicitly
// says is a complete ad by itself.

const hvac = {
  business: {
    industry: "home services",
    description: "Local company installing and repairing heating and air conditioning for homeowners",
    audience: "Homeowners 35 to 65 in older houses with a system past ten years old",
  },
  brand: { colors: ["#1F4E5F", "#F26430", "#F4F1EC"] },
};

const cleaning = {
  business: {
    industry: "home services",
    description: "Local house cleaning company doing recurring and deep cleans for homeowners",
    audience: "Working households 30 to 55 with kids, two incomes and no spare Saturday",
  },
  brand: { colors: ["#3F7D6E", "#E9C46A", "#FBF9F4"] },
};

const landscaping = {
  business: {
    industry: "home services",
    description: "Local landscaping company doing garden clearance, planting and lawn care",
    audience: "Homeowners 35 to 70 with a garden that got away from them",
  },
  brand: { colors: ["#4A5D3A", "#D9A441", "#F5F2E8"] },
};

const painting = {
  business: {
    industry: "home services",
    description: "Local painting and decorating company doing interior repaints for homeowners",
    audience: "Homeowners 30 to 60 repainting before a sale or after moving in",
  },
  brand: { colors: ["#2E4057", "#E8871E", "#F7F4EF"] },
};

export const HOME_SERVICES = {
  industry: "home_services",
  label: "Home Services",
  businessType: "local_service",
  casts: { hvac, cleaning, landscaping, painting },
  templates: [
    {
      id: "home-services-01", cast: "hvac", register: "the work being done", aspect: "4:5",
      angle: {
        label: "The service nobody books until it fails",
        // ⚠️ THE HOOK IS AIMING THE CAMERA, not just arguing. The first run of this
        // template said "a system that gets serviced runs years longer", the art
        // director framed a whole wall unit, and the fascia came back reading
        // "COMFORTFLOW HVAC / 1-800-555-FLOW". Naming the coils and the gauge face
        // as the evidence puts the crop on parts that have no badge. See casting.mjs.
        hook: "Gloved hands on a manifold gauge, reading the pressure off a stripped-down coil",
        buyer_reason: "They only call when the house is already too hot",
        awareness: "problem_aware",
      },
      headline: "BOOK IT BEFORE JULY.", callouts: ["SAME WEEK SLOTS"], cta: "BOOK A SERVICE",
      alt: "HVAC ad showing gloved hands holding a manifold gauge against a stripped-down coil",
    },
    {
      id: "home-services-02", cast: "cleaning", register: "before / after", aspect: "1:1",
      angle: {
        label: "The kitchen you stopped seeing",
        // ⚠️ NEVER ASK FOR CLUTTER — CLUTTER IS INVENTED PRINTED MATTER. Two runs
        // proved it. Run one left a microfibre cloth on the counter and it read
        // "RESTORE & SHINE"; run two staged a "cluttered" worktop and filled it
        // with an invented cereal box ("MORNING HARVEST"), junk mail ("HUGE SALE!",
        // "LOCAL PIZZA OFFER") and per-half BEFORE/AFTER labels the register
        // forbids. Paper, packaging and post are the densest lettering magnets
        // there are, and "messy" is a direct instruction to add them.
        // So the mess is GREASE AND LIMESCALE on hard surfaces — dirt with no
        // words in it — and the difference the reader sees is the surface itself.
        hook: "The same tiles and worktop greasy and limescaled, then clean, nothing on either surface",
        buyer_reason: "They have stopped noticing how far it has slipped",
        awareness: "unaware",
      },
      headline: "FOUR HOURS.", callouts: [], cta: "GET A QUOTE",
      alt: "Cleaning ad showing the same kitchen cluttered and then clear, same angle and light",
    },
    {
      id: "home-services-03", cast: "landscaping", register: "the customer's moment", aspect: "4:5",
      angle: {
        label: "Getting the garden back",
        hook: "You get the weekend back with the garden",
        buyer_reason: "Every Saturday goes to a job that is never finished",
        awareness: "problem_aware",
      },
      headline: "HAVE YOUR SATURDAY BACK.", callouts: [], cta: "BOOK A CLEARANCE",
      alt: "Landscaping ad showing a homeowner sitting in a cleared garden at the end of the job",
    },
    {
      id: "home-services-04", cast: "painting", register: "the work being done", aspect: "4:5",
      angle: {
        label: "The line that makes it look professional",
        hook: "The cut-in at the ceiling is what separates a pro job from a weekend one",
        buyer_reason: "They tried it themselves and the edges gave it away",
        awareness: "solution_aware",
      },
      headline: "LOOK AT THE EDGES.", callouts: ["TWO COATS", "FURNITURE COVERED"], cta: "GET A QUOTE",
      alt: "Painting ad showing a brush cutting a clean line where wall meets ceiling",
    },
    {
      id: "home-services-05", cast: "hvac", register: "big type", aspect: "1:1",
      angle: {
        label: "The emergency premium",
        hook: "A breakdown in a heatwave costs more than the service that prevents it",
        buyer_reason: "They are weighing a service call against doing nothing",
        awareness: "problem_aware",
      },
      headline: "A BREAKDOWN IN AUGUST COSTS MORE THAN A SERVICE IN MAY.",
      callouts: [], cta: "BOOK A SERVICE",
      alt: "HVAC ad with the claim set large on a flat brand field and the call to action low in the frame",
    },
    {
      id: "home-services-06", cast: "cleaning", register: "the work being done", aspect: "1:1",
      angle: {
        label: "The parts a quick clean skips",
        hook: "Skirting, tracks, the top of the door frame",
        buyer_reason: "They have had cleaners who did the visible half",
        awareness: "product_aware",
      },
      headline: "WE DO THE TOP OF THE DOOR.", callouts: ["SKIRTING", "WINDOW TRACKS"], cta: "SEE THE CHECKLIST",
      alt: "Cleaning ad showing a cloth running along the top edge of a door frame",
    },
    {
      id: "home-services-07", cast: "landscaping", register: "before / after", aspect: "4:5",
      angle: {
        label: "One day of clearance",
        hook: "Two years of overgrowth goes in a single day",
        buyer_reason: "They think it is too far gone to be worth quoting",
        awareness: "problem_aware",
      },
      headline: "ONE DAY.", callouts: [], cta: "BOOK A CLEARANCE",
      alt: "Landscaping ad showing the same garden overgrown and cleared, same framing and light",
    },
    {
      id: "home-services-08", cast: "painting", register: "the place", aspect: "1:1",
      angle: {
        label: "The room the day after",
        hook: "You move back in the next morning, not the next week",
        buyer_reason: "They are dreading living around a decorating job",
        awareness: "solution_aware",
      },
      headline: "BACK IN BY MORNING.", callouts: ["LOW ODOUR"], cta: "GET A QUOTE",
      alt: "Painting ad showing a finished, furnished living room with no sign of work left behind",
    },
    {
      id: "home-services-09", cast: "hvac", register: "the work being done", aspect: "1:1",
      angle: {
        label: "What a service actually includes",
        hook: "Coils, filter, refrigerant, drain, and the electrical connections",
        buyer_reason: "They do not know what they are paying for",
        awareness: "unaware",
      },
      headline: "FIVE CHECKS, NOT ONE.", callouts: ["COILS", "REFRIGERANT"], cta: "BOOK A SERVICE",
      alt: "HVAC ad showing a gauge set connected to a unit with the technician's hands on the controls",
    },
    {
      id: "home-services-10", cast: "cleaning", register: "big type", aspect: "4:5",
      angle: {
        label: "What the hours are worth",
        // ⚠️ TYPE ONLY, NO ROOM. The first run staged this over a strewn floor and
        // filled it with invented newspaper mastheads ("THE WEEKEND POST", "MAYOR
        // ANNOUNCES NEW PARK") and an invented children's book. Same law as
        // template 02: a scene described as messy is a scene asking for print.
        // "big type" needs no room at all, and its own entry says the claim set
        // large is a complete ad on its own.
        hook: "The claim alone, set large on a flat brand field, no room and no objects in frame",
        buyer_reason: "They are treating cleaning as a cost rather than an hour rate",
        awareness: "problem_aware",
      },
      headline: "SIX HOURS OF YOUR WEEKEND, OR ONE VISIT.",
      callouts: [], cta: "GET A QUOTE",
      alt: "Cleaning ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "home-services-11", cast: "landscaping", register: "the work being done", aspect: "1:1",
      angle: {
        label: "Cut to the right height",
        hook: "Most lawns are cut too short, which is why they burn off",
        buyer_reason: "They blame the weather for a lawn that never recovers",
        awareness: "unaware",
      },
      headline: "YOUR LAWN IS CUT TOO SHORT.", callouts: [], cta: "BOOK LAWN CARE",
      alt: "Landscaping ad showing a mower mid-pass with the cut height visible in the grass",
    },
    {
      id: "home-services-12", cast: "painting", register: "the customer's moment", aspect: "4:5",
      angle: {
        label: "Walking back in",
        hook: "The first look at a room you have been avoiding",
        buyer_reason: "They have lived with the same tired walls for years",
        awareness: "problem_aware",
      },
      headline: "THE FIRST LOOK.", callouts: [], cta: "GET A QUOTE",
      alt: "Painting ad showing a homeowner stepping into a freshly painted room",
    },
    {
      id: "home-services-13", cast: "hvac", register: "the place", aspect: "4:5",
      angle: {
        label: "Stocked for the common failures",
        hook: "The parts that fail most are already on the shelf",
        buyer_reason: "Their last repair waited a week on an ordered part",
        awareness: "product_aware",
      },
      headline: "THE PART IS ALREADY HERE.", callouts: ["NO PARTS WAIT"], cta: "BOOK A REPAIR",
      alt: "HVAC ad showing a workshop shelf of capacitors, motors and filters ready to go out",
    },
    {
      id: "home-services-14", cast: "cleaning", register: "the customer's moment", aspect: "4:5",
      angle: {
        label: "Coming home to it",
        hook: "You did not do it and it is done",
        buyer_reason: "The relief is the product, not the cleaning",
        awareness: "solution_aware",
      },
      headline: "YOU DIDN'T DO IT. IT'S DONE.", callouts: [], cta: "BOOK A CLEAN",
      alt: "Cleaning ad showing someone setting bags down in a kitchen that is already clean",
    },
    {
      id: "home-services-15", cast: "landscaping", register: "big type", aspect: "1:1",
      angle: {
        label: "The quote nobody gives",
        hook: "A price on the visit, not after the work",
        buyer_reason: "They have been burned by a bill that grew",
        awareness: "problem_aware",
      },
      headline: "THE PRICE WE QUOTE IS THE PRICE YOU PAY.",
      callouts: [], cta: "GET A QUOTE",
      alt: "Landscaping ad with the claim set large on a flat brand field and the call to action low",
    },
  ],
};
