// Beauty & Wellness Services — 15 templates across 4 invented local businesses.
//
// ⚠️ CASTING: THE TREATMENT, NOT THE TROLLEY. A med spa shot fills its background
// with lettering magnets — product bottles on a trolley, a framed certificate on
// the wall, an embroidered tunic, a reception fascia. All of them come back with
// an invented brand or an invented credential, and the certificate is the worst
// of the four because a fabricated qualification is not merely fake, it is a
// claim about competence. See casting.mjs.
//
// Safe here: hands, skin, steam, water, a folded towel with no border print, a
// stone bowl, a treatment bed, warm light. Frame close enough that the room is
// texture rather than inventory.
//
// ⚠️ NO PRACTITIONER'S FACE — FORBIDDEN_REGISTERS drops "the person" and the
// staging follows it. Hands and forearms carry every one of these shots.

const facial = {
  business: {
    industry: "med spa",
    description: "A local skin clinic offering facials, peels and consultations",
    audience: "Adults 30 to 55 who have plateaued on at-home skincare",
  },
  brand: { colors: ["#B08D7A", "#2B2724", "#F9F5F0"] },
};

const nails = {
  business: {
    industry: "nail salon",
    description: "A local nail studio doing structured manicures and natural nail repair",
    audience: "Adults 25 to 50 whose nails break within a week of a manicure",
  },
  brand: { colors: ["#C08497", "#26222A", "#FAF6F4"] },
};

const massage = {
  business: {
    industry: "massage therapy",
    description: "A local clinic doing deep tissue and sports massage by appointment",
    audience: "Desk workers 30 to 60 with a neck and shoulder problem they ignore",
  },
  brand: { colors: ["#5C7A6B", "#22201D", "#F5F4EF"] },
};

const brows = {
  business: {
    industry: "brow and lash studio",
    description: "A local studio doing brow shaping, tinting and lash lifts",
    audience: "Adults 22 to 45 who over-plucked once and never recovered the shape",
  },
  brand: { colors: ["#8A6F5C", "#231F1C", "#F8F4EF"] },
};

export const BEAUTY_WELLNESS_SERVICES = {
  industry: "beauty_wellness_services",
  label: "Beauty & Wellness Services",
  businessType: "local_service",
  casts: { facial, nails, massage, brows },
  templates: [
    {
      id: "beauty-wellness-services-01", cast: "facial", register: "the work being done", aspect: "4:5",
      angle: { label: "The bit you cannot do at home", hook: "Gloved hands working a peel across a jawline under a lamp", buyer_reason: "Their at-home routine stopped making a difference a year ago", awareness: "problem_aware" },
      headline: "YOUR SHELF HAS STALLED.", callouts: ["CONSULT FIRST"], cta: "BOOK A CONSULT",
      alt: "Skin clinic ad showing gloved hands working a treatment across a jawline",
    },
    {
      id: "beauty-wellness-services-02", cast: "nails", register: "the work being done", aspect: "1:1",
      angle: { label: "Structure, not colour", hook: "A file shaping the free edge of a natural nail, close and precise", buyer_reason: "They pick colour and ignore the thing that makes it last", awareness: "unaware" },
      headline: "THE SHAPE IS WHY IT LASTS.", callouts: [], cta: "BOOK A MANICURE",
      alt: "Nail studio ad showing a file shaping the edge of a natural nail in close detail",
    },
    {
      id: "beauty-wellness-services-03", cast: "massage", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Turning your head again", hook: "The first full look over the shoulder in months", buyer_reason: "They have adapted around a stiff neck instead of fixing it", awareness: "problem_aware" },
      headline: "TURN YOUR HEAD PROPERLY.", callouts: [], cta: "BOOK A SESSION",
      alt: "Massage clinic ad showing someone rolling their shoulders easily at the end of a session",
    },
    {
      id: "beauty-wellness-services-04", cast: "brows", register: "before / after", aspect: "1:1",
      angle: { label: "The shape coming back", hook: "The same brow, mapped and shaped, same light on both sides", buyer_reason: "They have been drawing them on for years", awareness: "solution_aware" },
      headline: "STOP DRAWING THEM ON.", callouts: [], cta: "BOOK A SHAPE",
      alt: "Brow studio ad showing the same brow before and after shaping in identical light",
    },
    {
      id: "beauty-wellness-services-05", cast: "facial", register: "big type", aspect: "1:1",
      angle: { label: "The consult is the product", hook: "A plan you can follow beats a treatment you cannot repeat", buyer_reason: "They keep buying single treatments with no thread between them", awareness: "unaware" },
      headline: "A PLAN, NOT A ONE OFF.", callouts: [], cta: "BOOK A CONSULT",
      alt: "Skin clinic ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "beauty-wellness-services-06", cast: "nails", register: "the place", aspect: "4:5",
      angle: { label: "One chair, one client", hook: "No queue, no overlap, no rushing the finish", buyer_reason: "They have been double-booked and hurried out", awareness: "problem_aware" },
      headline: "ONE CHAIR. ONE CLIENT.", callouts: [], cta: "BOOK A MANICURE",
      alt: "Nail studio ad showing a single quiet manicure station in warm daylight",
    },
    {
      id: "beauty-wellness-services-07", cast: "massage", register: "the work being done", aspect: "1:1",
      // ⚠️ NO TOWEL EDGE IN FRAME. The first run laid a folded towel under the
      // shoulder and set a logo on its border reading "Breathe Bodywork" — a
      // treatment towel has a woven or printed border, which is a lettering
      // surface. Skin filling the frame has none.
      angle: { label: "Where the knot actually is", hook: "A forearm working along the edge of a shoulder blade, bare skin filling the frame", buyer_reason: "They point at their neck when the problem is lower", awareness: "unaware" },
      headline: "IT'S NOT YOUR NECK.", callouts: [], cta: "BOOK A SESSION",
      alt: "Massage clinic ad showing a forearm working along the edge of a shoulder blade",
    },
    {
      id: "beauty-wellness-services-08", cast: "brows", register: "the work being done", aspect: "4:5",
      // ⚠️ THE THREAD, NOT THE PENCIL. The first run printed "ARCH & DEFINE" down
      // the barrel of the pencil — a cosmetic tool has its name on the barrel, and
      // a barrel is the one shape in frame long enough to hold a wordmark. Mapping
      // thread and fingertips do the same job with nothing to print on.
      angle: { label: "Mapped before touched", hook: "Fingertips drawing a taut mapping thread along a brow line, close in", buyer_reason: "One bad wax took two years to grow back", awareness: "problem_aware" },
      headline: "MEASURED BEFORE TOUCHED.", callouts: ["MAPPED FIRST"], cta: "BOOK A SHAPE",
      alt: "Brow studio ad showing a brow being measured and mapped before shaping",
    },
    {
      id: "beauty-wellness-services-09", cast: "facial", register: "the customer's moment", aspect: "4:5",
      angle: { label: "The look in the mirror after", hook: "The quiet check in the mirror on the way out", buyer_reason: "The result is what they came for and nobody photographs it", awareness: "solution_aware" },
      headline: "THE LOOK ON THE WAY OUT.", callouts: [], cta: "BOOK A CONSULT",
      alt: "Skin clinic ad showing someone checking their skin in a mirror after a treatment",
    },
    {
      id: "beauty-wellness-services-10", cast: "nails", register: "big type", aspect: "4:5",
      angle: { label: "The week two test", hook: "A manicure is only good if it survives a fortnight", buyer_reason: "Theirs chips by day four", awareness: "problem_aware" },
      headline: "IF IT CHIPS BY FRIDAY, IT WASN'T A MANICURE.", callouts: [], cta: "BOOK A MANICURE",
      alt: "Nail studio ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "beauty-wellness-services-11", cast: "massage", register: "the place", aspect: "1:1",
      angle: { label: "A clinic, not a spa", hook: "A treatment room set up for work rather than atmosphere", buyer_reason: "They want the problem fixed, not candles", awareness: "solution_aware" },
      headline: "NO CANDLES. NO PANPIPES.", callouts: [], cta: "BOOK A SESSION",
      alt: "Massage clinic ad showing a plain, well-lit treatment room set up for work",
    },
    {
      id: "beauty-wellness-services-12", cast: "brows", register: "the customer's moment", aspect: "1:1",
      angle: { label: "Not reaching for the pencil", hook: "The first morning you skip the step entirely", buyer_reason: "Ten minutes a day goes on drawing brows", awareness: "problem_aware" },
      headline: "TEN MINUTES BACK.", callouts: [], cta: "BOOK A SHAPE",
      alt: "Brow studio ad showing someone leaving a bathroom mirror without reaching for a pencil",
    },
    {
      id: "beauty-wellness-services-13", cast: "facial", register: "before / after", aspect: "4:5",
      angle: { label: "Six weeks of a plan", hook: "The same cheek at week one and week six, same light", buyer_reason: "They want to see a course of treatment, not one visit", awareness: "product_aware" },
      headline: "WEEK ONE. WEEK SIX.", callouts: [], cta: "BOOK A CONSULT",
      alt: "Skin clinic ad showing the same cheek at the start and end of a course, identical light",
    },
    {
      id: "beauty-wellness-services-14", cast: "massage", register: "big type", aspect: "1:1",
      angle: { label: "The desk is the cause", hook: "Eight hours at a desk is the injury, the weekend is not the cure", buyer_reason: "They treat it as tiredness rather than load", awareness: "unaware" },
      headline: "YOUR DESK DID THIS. A WEEKEND WON'T UNDO IT.", callouts: [], cta: "BOOK A SESSION",
      alt: "Massage clinic ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "beauty-wellness-services-15", cast: "nails", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Hands you stop hiding", hook: "Reaching for a coffee without folding your fingers under", buyer_reason: "They hide their hands in meetings", awareness: "problem_aware" },
      headline: "STOP HIDING YOUR HANDS.", callouts: [], cta: "BOOK A MANICURE",
      alt: "Nail studio ad showing a hand relaxed around a coffee cup on a table",
    },
  ],
};
