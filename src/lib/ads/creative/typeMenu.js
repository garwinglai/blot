/**
 * HOW THE WORDS ARE SET — an axis separate from what container holds them.
 *
 * ⚠️ Case, width and emphasis (the ordinary tools of setting type) are a separate
 * decision from the container (a block, a plate, a pill, a bar). Left as one
 * question, "what shape holds the words" crowds out "how do the letters
 * themselves behave," and colour, weight and size end up the only vocabulary in
 * play. Splitting HOW from WHAT is the same fix OVERLAY_PLACEMENTS already made
 * for WHERE from WHAT.
 *
 * ⚠️ Sorted per business type, never shortened. Same contract as
 * partitionFinishesByAwareness and the awareness shot menu: everything stays
 * reachable, because a florist occasionally wants the treatment a SaaS usually
 * wants, and a menu that removes options is a menu that produces four kinds of
 * ad. The fit is stated with its REASON, which is what makes it survive
 * compression into a scene.
 */

/**
 * ⚠️ Content and craft, never geometry. This pipeline draws its own instructions when
 * they describe shapes: "fills the frame with deliberate weight and margin" came back as
 * a white border, and "Progress bar" came back as those two words rendered in the ad. So
 * each entry says how the LETTERS behave, and none of them names a container, a
 * measurement or a percentage.
 */
export const TYPE_TREATMENTS = [
  {
    id: "one weight, set big",
    craft: "every word at the same size and weight, filling its measure. Nothing is emphasised "
      + "because the sentence is the whole design",
  },
  {
    id: "scale contrast",
    craft: "one word or number several times larger than the rest of the line, the small words "
      + "tucked tight against it. The eye lands on the big thing and reads the rest after",
  },
  {
    id: "one word carries it",
    craft: "the line set plainly with a single word in the accent colour, or underlined, or "
      + "ringed as if by hand. Everything else stays quiet so that one word lands",
  },
  {
    id: "caps, wide and heavy",
    craft: "short lines in capitals, stacked tight with little air between them. The setting "
      + "that still reads at thumbnail size and from across a room",
  },
  {
    id: "condensed and tall",
    craft: "narrow letters set very large, so a long claim still reads at display size instead "
      + "of breaking into four polite lines",
  },
  {
    id: "editorial serif",
    craft: "a serif set large with generous line spacing and wide margins — the register of a "
      + "magazine page rather than a promotion",
  },
  {
    id: "hand-lettered",
    craft: "the line written by hand, uneven and quick, as if someone marked the picture up "
      + "rather than designed it",
  },
  {
    id: "stacked block",
    craft: "the line broken into rows of roughly equal width that lock together into a solid "
      + "mass of type, each row filling its width",
  },
  {
    id: "type off the edge",
    craft: "set large enough that a letter or two runs past the frame, so the words read as "
      + "scale rather than as a caption laid on top",
  },
  {
    id: "small and quiet",
    craft: "the line set modestly to one side, letting the picture carry the ad. Earns its "
      + "place only when the picture is genuinely strong on its own",
  },
];

const byId = new Map(TYPE_TREATMENTS.map((t) => [t.id, t]));

/**
 * Which settings suit which business, and WHY.
 *
 * ⚠️ THE REASON IS LOAD-BEARING, not decoration. A bare list of preferred settings reads
 * as a taste ranking and loses to whatever the shot wants; a reason the art director can
 * apply is what makes the choice hold when the brief is compressed into one paragraph.
 * Same lesson as the software frame-division block, which only started working once it
 * said why an interface needs the type to have a ground of its own.
 */
const FIT_BY_TYPE = {
  saas: {
    fits: ["one weight, set big", "scale contrast", "caps, wide and heavy", "condensed and tall", "one word carries it"],
    reason: "the picture is already a screen carrying dozens of small labels, so the ad's own "
      + "words win by being few and very large — the opposite of what they sit beside",
  },
  app: {
    fits: ["one weight, set big", "scale contrast", "caps, wide and heavy", "condensed and tall", "one word carries it"],
    reason: "the picture is already a screen carrying dozens of small labels, so the ad's own "
      + "words win by being few and very large — the opposite of what they sit beside",
  },
  ecommerce: {
    fits: ["editorial serif", "scale contrast", "one weight, set big", "type off the edge", "small and quiet"],
    reason: "the words share the frame with a real photographed object, so they set the tone "
      + "and hand the frame to the product rather than competing with it for attention",
  },
  local_service: {
    fits: ["hand-lettered", "one word carries it", "editorial serif", "one weight, set big", "small and quiet"],
    reason: "this is bought on trust, and lettering that looks hand-made or editorial reads as "
      + "a person who does the work rather than as a company running a promotion",
  },
};

/**
 * The settings that suit this business, and the ones that are a stretch for it.
 *
 * Never removes: `fits` and `stretch` always partition the whole menu, so every setting
 * stays reachable for the ad that genuinely wants it.
 *
 * @param {string} businessType — from resolveBusinessType
 * @returns {{fits: object[], stretch: object[], reason: string}}
 */
export function partitionTypeByBusiness(businessType) {
  const entry = FIT_BY_TYPE[businessType] || FIT_BY_TYPE.ecommerce;
  const fits = entry.fits.map((id) => byId.get(id)).filter(Boolean);
  const chosen = new Set(entry.fits);
  return {
    fits,
    stretch: TYPE_TREATMENTS.filter((t) => !chosen.has(t.id)),
    reason: entry.reason,
  };
}

/**
 * The block that goes in the art-director brief.
 *
 * Mirrors renderFinishMenu deliberately — same fits/stretch shape, same "still available"
 * wording — so the two menus read as siblings rather than as two systems.
 *
 * @param {{businessType?: string}} args
 * @returns {string} "" when the business type is unknown, so the caller can drop the block
 */
export function renderTypeMenu({ businessType = null } = {}) {
  if (!businessType) return "";
  const { fits, stretch, reason } = partitionTypeByBusiness(businessType);
  if (!fits.length) return "";

  const entry = (t) => `- ${t.id} — ${t.craft}`;
  const lines = [
    "[HOW THE WORDS ARE SET — PICK ONE]",
    // ⚠️ STATED AS A SEPARATE DECISION FROM THE TREATMENT BELOW, out loud. Left implicit,
    // "how the words are set" collapses into "what shape holds them" and this whole block
    // buys nothing — which is precisely how the container menu came to be the only answer.
    "This is a different question from what sits behind the words. Decide how the lettering "
    + "itself behaves first, then choose what it sits on and where that goes.",
    "",
    ...fits.map(entry),
  ];
  if (stretch.length) {
    lines.push(
      "",
      `A stretch for this kind of business, because ${reason}. Still available, and right when `
      + "this particular ad calls for it:",
      ...stretch.map(entry),
    );
  }
  return lines.join("\n");
}
