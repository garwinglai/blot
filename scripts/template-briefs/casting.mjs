// The casting law for this library, and the only reliable defence against it.
//
// ⚠️ ANY SURFACE IN FRAME THAT PLAUSIBLY CARRIES PRINTED TEXT WILL BE GIVEN
// INVENTED TEXT. Not "sometimes" — this is the most reproducible failure in the
// whole pipeline, and it is wider than the bottle-label case
// project_landing_gallery recorded. Measured on this library's first five frames:
//
//   home-services-01  an air conditioner fascia came back reading "COMFORTFLOW
//                     HVAC" with a fabricated phone number, "1-800-555-FLOW"
//   home-services-02  a microfibre cloth on a worktop came back reading
//                     "RESTORE & SHINE"
//
// Neither brief named a company. Neither passed a brandMark. The model wrote both
// because appliances carry badges and cleaning cloths carry logos, and a surface
// that wants lettering gets lettering invented for it.
//
// ⚠️ THERE IS NO PROMPT FIX, AND ASKING FOR ONE MAKES IT WORSE. A named
// prohibition summons the thing — the gallery's rerun with the name removed
// invented a *different* company, and every negative appended to these prompts has
// behaved the same way. See feedback_image_prompts_positive_and_short.
//
// So the defence is CASTING and FRAMING, stated positively:
//
//   1. Cast objects with no lettering surface. Wool, linen, stoneware, wood,
//      cast iron, stone, glass, produce, plants, water, skin, hands, tools with
//      no fascia. All of these read as themselves with nothing written on them.
//
//   2. When the subject IS a branded object — an appliance, a machine, a
//      packaged good — frame past the badge. Hands and the working part fill the
//      frame: coils, a gauge face, a cut edge, the seam being sealed. A tight
//      crop has nowhere to put a logo.
//
//   3. Never cast a prop whose whole job is to carry a name: a signwritten van,
//      an embroidered polo, a yard sign, a shop fascia, a spray bottle, a
//      packaging box, a branded cloth, a laptop lid.
//
// ⚠️ THE COST OF GETTING THIS WRONG IS NOT A UGLY FRAME, IT IS A FAKE COMPANY
// SHIPPED IN THE PRODUCT. An invented brand with an invented phone number, sitting
// in a library an owner browses as "ads that work", is the same class of thing as
// an invented customer review. It has to be caught before the frame ships, which
// is why every batch gets looked at.

// ── MEASURED ON THE FIRST FULL BATCH (180 frames, 29 rejected, 16%) ──────────
//
// The casting rules above took the reject rate from roughly half, on the five
// smoke-test frames written before them, down to 16%. What follows is what the
// full batch added — each one cost a frame, and none of them is guessable.
//
// ⚠️ NEVER ASK FOR CLUTTER. "A cluttered worktop" and "a strewn floor" are direct
// instructions to add printed matter, because clutter in a home IS paper: junk
// mail, cereal boxes, newspapers, children's books. Two cleaning frames came back
// carrying invented mastheads ("MORNING HARVEST", "THE WEEKEND POST", "HUGE
// SALE!"). Where a "before" state is needed, use dirt with no words in it —
// grease, limescale, overgrowth, wear — not mess.
//
// ⚠️ A CERTIFICATE ON A WALL IS A FABRICATED CREDENTIAL, and it is the most
// serious thing this pipeline produces. Clinic and office backgrounds hang framed
// diplomas and registration numbers by default; a plaque came back reading
// "SILENT WAIT & CO. EST 1998", inventing both a firm and its founding year. Any
// register that shows a room in a professional or medical setting needs the hook
// to frame low, tight, or straight down so no wall enters.
//
// ⚠️ A POUR NEEDS A VESSEL AND A VESSEL TAKES A LABEL. "Shoot the food, not the
// package" holds until the shot requires pouring or serving, at which point a
// bottle enters and gets branded ("SOLAIA"). Name a vessel with no label surface
// in the hook — a stoneware cruet, a plain carafe, a stone bowl.
//
// ⚠️ MOULDED AND EMBOSSED FACES CARRY BRANDING IN RELIEF. A chocolate bar's
// moulded face came back stamped "AUGUSTE"; a kettlebell's flat face took "IRON
// FORGE" above its weight number. Shoot shards, broken edges, and handle-on.
//
// ── COPY RULES, same evidence ────────────────────────────────────────────────
//
// ⚠️ AT MOST TWO CALLOUTS. Every brief written with three rendered two, or two
// and an empty coloured blob. How many survive is the art director's composition
// call, so a third is not a request, it is a coin flip.
//
// ⚠️ NEVER PUT A COUNT IN A HEADLINE. "FOUR REASONS IT LASTS" over two rendered
// callouts is an ad that lies about itself, and the count is decided downstream
// of the brief.
//
// ⚠️ KEEP HEADLINES SHORT WHERE A SIDE PANEL IS LIKELY. A long headline in a
// narrow vertical panel gets set rotated ninety degrees — legible on a contact
// sheet, unreadable in a feed. It happened twice on the same frame.
//
// ⚠️ GARBLED AND DUPLICATED TYPE IS MODEL VARIANCE, NOT A BRIEF DEFECT.
// "EIGHTTEEN MONTHS", "TOII& TELL YOU OFF", "SNA SNAP", "MESSAGE. MESSAGE." — all
// from briefs with nothing wrong with them. Reroll these unchanged; do not
// rewrite a brief that is already correct.

/** Objects that have come back clean, by material. Safe to cast as a hero. */
export const CLEAN_MATERIALS = [
  "wool", "linen", "cotton", "stoneware", "unglazed ceramic", "wood", "cast iron",
  "stone", "plain glass", "water", "soil", "plants", "produce", "bare skin",
  "hands", "hair", "paint on a wall", "tile", "concrete",
];

/** Surfaces that reliably attract invented lettering. Frame past them or recast. */
export const LETTERING_MAGNETS = [
  "appliance fascias", "machine badges and model plates", "spray bottles",
  "tubes and jars", "packaging boxes and bags", "cans and cartons",
  "signwritten vehicles", "embroidered uniforms", "shop fascias and yard signs",
  "branded cloths and towels", "laptop lids and phone backs", "product labels",
  "certificates and framed awards", "price tags", "delivery boxes",
];
