/**
 * FINISH — how the picture is lit and styled, an axis of its own, separate from
 * subject and register.
 *
 * The AI tell is almost never the subject. It is impossible light, too much
 * depth-of-field falloff, and everything being too styled. This makes the
 * produced look ONE option out of five rather than an unstated default: awareness
 * picks the band, the rotation picks within it, and the model can override.
 *
 * ⚠️ Positive phrasing only. A named exclusion is still a named thing and
 * diffusion models draw it, so no entry says "not cinematic" or "no bokeh" — each
 * describes the light it wants.
 *
 * ⚠️ Craft, not subject. `CRAFT_BY_TYPE` (businessTypeRegisters.js) is the sibling
 * constant for HOW an ad is made; keep subject decisions (what the ad shows) out
 * of both, or a "craft" line ends up dictating what appears in every ad of a type.
 *
 * Pure — no IO, fully unit-testable.
 */

/**
 * The five finishes, ordered least produced to most.
 *
 * `direction` is injected verbatim into the art director's brief, so it is written
 * as an instruction about light and styling and nothing else.
 */
export const FINISHES = [
  {
    id: "phone_shot",
    label: "Phone shot",
    blurb: "Looks like a customer took it. Flat indoor light, nothing styled.",
    direction:
      "Flat available light, the kind an ordinary room gives you. Everything in focus front to "
      + "back, a little grain, the frame slightly off-centre and handheld. Surfaces show their "
      + "real wear. It reads as something a customer took themselves and sent to a friend.",
  },
  {
    id: "catalogue",
    label: "Catalogue",
    blurb: "Even, honest light. Clean and clear, the way a good product page looks.",
    /**
     * ⚠️ The background needs its own sharpness instruction, not just the subject's.
     * Left unstated, the model blurs it (shallow depth of field is one of the most
     * reliable AI tells), even when the subject itself is sharp.
     *
     * Scoped to the two middle finishes on purpose: `phone_shot` already says
     * "everything in focus front to back", `studio` has no background to resolve,
     * and `campaign` is the openly-produced look where falloff is a legitimate choice.
     */
    direction:
      "Even, honest light falling from every side at once, shadows soft and open. The whole "
      + "subject stays sharp and readable end to end, colour true to life, and whatever sits "
      + "behind it is just as sharp, holding its own detail at the same crispness. Clean and "
      + "plain, the look of a well-photographed catalogue page.",
  },
  {
    id: "editorial",
    label: "Editorial",
    blurb: "Styled and composed like a magazine page, still a real place.",
    // Same background rule as `catalogue` above — see the note there. An editorial page is
    // styled, and the room in it is still a room you could walk into and read the labels in.
    direction:
      "Considered light with gentle direction and shape, shadows soft but present. Styled and "
      + "composed the way a magazine page is, while staying a real place with real surfaces. "
      + "Focus carries across the whole subject so all of it stays legible, and the room behind "
      + "keeps its own detail at that same sharpness, so the place reads as somewhere real.",
  },
  {
    id: "studio",
    label: "Studio",
    blurb: "Controlled light on a clean ground. Crisp and product-forward.",
    direction:
      "Controlled, even studio light on a seamless ground. Crisp edges, deliberate soft shadow "
      + "under the subject, colour exact. Product-forward and uncluttered.",
  },
  {
    id: "campaign",
    label: "Campaign",
    blurb: "The loud, produced look. Right when you are shouting an offer.",
    // ⚠️ THE PRODUCED LOOK IS ALLOWED, AND IT IS ONE OF FIVE. Removing it entirely
    // would be the opposite mistake: a price-burst offer ad for a most-aware reader
    // SHOULD look like an advertisement. It is reachable only from most_aware, which
    // is the whole discipline this file adds.
    direction:
      "Strong directional light with real contrast and saturated colour, shaped to make the "
      + "subject the loudest thing in the frame. Openly produced, the way a promotional "
      + "advertisement is.",
  },
];

export const FINISH_IDS = FINISHES.map((f) => f.id);

// The finish pick belongs to the art director; see renderFinishMenu below.

const BY_ID = new Map(FINISHES.map((f) => [f.id, f]));

/**
 * Which finishes suit a reader at each awareness stage.
 *
 * The logic is the same one AWARENESS_CHROME already applies to text treatments,
 * one axis over: a reader who does not know the category exists scrolls past
 * something that looks like a brand advertisement, so cold stages get the finishes
 * that look like life. A reader ready to buy is not fooled by a candid and does not
 * need to be, so the produced look is correct at the bottom of the ladder.
 *
 * ⚠️ `campaign` IS REACHABLE FROM most_aware ONLY. That single line is what stops
 * every ad coming back cinematic, and it is the point of the file.
 */
export const FINISH_BANDS = {
  unaware: ["phone_shot", "catalogue"],
  problem_aware: ["phone_shot", "catalogue", "editorial"],
  solution_aware: ["catalogue", "editorial", "studio"],
  product_aware: ["catalogue", "editorial", "studio"],
  most_aware: ["editorial", "studio", "campaign"],
};

/**
 * The band when awareness is unknown — which is most of the chat path today.
 *
 * Deliberately the two safe middles. Not `campaign`: an unstated awareness must
 * not default to the produced look, or every ad with no awareness set comes back
 * cinematic.
 */
export const DEFAULT_FINISH_BAND = ["catalogue", "editorial"];

/** @returns {string[]} finish ids that suit this awareness stage. */
export function finishBandForAwareness(awareness) {
  const band = FINISH_BANDS[String(awareness || "").trim()];
  return band && band.length ? band : DEFAULT_FINISH_BAND;
}

/** Look one up by id. Returns null rather than guessing at an unknown name. */
export function finishById(id) {
  return BY_ID.get(String(id || "").trim()) || null;
}

/**
 * The starting point for one ad in a set — not the verdict. The art director picks
 * the actual finish from renderFinishMenu; this only sets where a cohort starts.
 *
 * The rotation is deterministic and free, so the same ad re-rolls to the same
 * starting light, and a cohort spreads across the band instead of coming back lit
 * identically — a guarantee N concurrent art director calls cannot make on their own.
 *
 * @param {Object} args
 * @param {string|null} [args.awareness] — Schwartz stage, picks the band
 * @param {number} [args.adIndex] — position in the set, rotates within the band
 * @returns {{id: string, label: string, direction: string}}
 */
export function resolveFinish({ awareness = null, adIndex = 0 } = {}) {
  const band = finishBandForAwareness(awareness);
  const i = Number.isInteger(adIndex) && adIndex >= 0 ? adIndex : 0;
  return finishById(band[i % band.length]) || finishById("catalogue");
}

/**
 * The finish is a menu with the facts attached, and the pick belongs to the model
 * that can see the product — same contract and shape as the shot menu. Nothing is
 * removed: misfits are shown WITH the reason they are a stretch, so `studio` and
 * `campaign` stay reachable when a product genuinely calls for them.
 *
 * ⚠️ The reason is what keeps `campaign` mostly out of reach. Stating why a finish
 * is a stretch (rather than hard-blocking it) is what stops most ads from coming
 * back cinematic while still letting the model choose it when it's right.
 */
export const FINISH_MISFIT_REASON = {
  unaware:
    "this reader does not know the category exists, so a picture that looks like a brand "
    + "advertisement is recognised as one and scrolled past before it is read",
  problem_aware:
    "this reader feels the problem but is not shopping yet, so a produced, campaign-lit "
    + "frame reads as being sold to rather than being shown something",
  solution_aware:
    "this reader is comparing options and wants to see the thing plainly, so a look that "
    + "flatters more than it shows works against the comparison",
  product_aware:
    "this reader knows you and is checking one specific thing, so a treatment that hides "
    + "detail behind atmosphere costs you the answer they came for",
  most_aware:
    "this reader has decided, so a candid that downplays the offer wastes the one moment "
    + "they were ready to act on",
};

/**
 * Split the five finishes into the ones that suit this reader and the ones that are a
 * stretch. Mirrors partitionShotsByAwareness deliberately, including the guarantee that
 * NOTHING is removed: with no awareness set every finish is a fit and `stretch` is empty.
 *
 * @param {string|null} awareness
 * @returns {{fits: Array, stretch: Array, reason: string|null}}
 */
export function partitionFinishesByAwareness(awareness) {
  const stage = String(awareness || "").trim();
  const band = FINISH_BANDS[stage];
  if (!band) return { fits: FINISHES, stretch: [], reason: null };
  const inBand = new Set(band);
  return {
    fits: FINISHES.filter((f) => inBand.has(f.id)),
    stretch: FINISHES.filter((f) => !inBand.has(f.id)),
    reason: FINISH_MISFIT_REASON[stage] || null,
  };
}

/**
 * The prompt block. Every finish, its own words, sorted by who this ad is for.
 *
 * ⚠️ THE STARTING POINT IS NAMED, and that is what keeps a SET from converging. The
 * rotation guaranteed spread across a cohort for free; handing the choice to N concurrent
 * calls with no coordination would let four ads pick the same light. So the deterministic
 * pick still rides in, stated the way `assignedRegister` already is — a place to start,
 * not an order.
 *
 * @param {Object} args
 * @param {string|null} [args.awareness]
 * @param {Object|null} [args.startingPoint] — from resolveFinish
 * @returns {string} empty when there is nothing useful to say
 */
export function renderFinishMenu({ awareness = null, startingPoint = null } = {}) {
  const { fits, stretch, reason } = partitionFinishesByAwareness(awareness);
  if (!fits.length) return "";

  const entry = (f) => `- ${f.id} — ${f.direction}`;
  const lines = [
    "[HOW THIS ONE IS LIT — PICK ONE AND WRITE THE SHOT TO IT]",
    "Light and styling for anything real in the frame. Choose from what this product actually "
    + "is and what this angle has to do, then name your choice in `finish` and write the scene "
    + "to it.",
    "",
    ...fits.map(entry),
  ];
  if (stretch.length) {
    lines.push(
      "",
      `A stretch for this ad's reader, because ${reason}. Still available, and right when this `
      + "product genuinely calls for it:",
      ...stretch.map(entry),
    );
  }
  if (startingPoint?.id) {
    lines.push(
      "",
      // Not "slot in the set" — that phrase already means the assigned register
      // elsewhere in the brief. The finish gets its own wording to stay unambiguous.
      `The rotation starts this ad at "${startingPoint.id}", so a cohort does not come back `
      + "lit identically. It is a starting point, not an order: take another when this product "
      + "is better served by it.",
    );
  }
  return lines.join("\n");
}
