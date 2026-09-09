/**
 * FINISH — how the picture is LIT AND STYLED, as an axis of its own.
 *
 * ⚠️ WHY THIS EXISTS: "it looks AI generated" is a LIGHTING problem, and we were
 * feeding it. `CRAFT_BY_TYPE` is one constant per business type, applied to every
 * register, every ad, every time — and for ecommerce it reads, in full,
 * "Photorealistic and professionally lit."
 *
 * Two things went wrong with that.
 *
 * 1. It CONTRADICTS our own menu. The `UGC` register says "handheld phone-camera
 *    feel, imperfect light, looks shot by a customer" while the craft block in the
 *    same prompt orders "professionally lit". This repo has learned twice that a
 *    rule written as prose inside a register loses to a rule stated in the craft
 *    block (see project_shot_selection_layers) — so UGC never came back as UGC.
 *
 * 2. The anti-cinematic counterweight was DELETED and never replaced. The retired
 *    scene schema used to mandate "clean, natural, even light, everyday setting;
 *    NOT a movie still". That came out during the prompt rebuild, correctly — an
 *    LLM should not be writing scenes — but nothing took its place. So the only
 *    lighting instruction left on the ecommerce path is "professionally lit", and
 *    diffusion models already default hard toward rim light, shallow depth, golden
 *    hour and film grain. "Professionally lit" is an accelerant on that prior, not
 *    a brake.
 *
 * The AI tell is almost never the subject. It is impossible light, too much
 * depth-of-field falloff, and everything being too styled. So this makes the
 * produced look ONE option out of five rather than the unstated default, and puts
 * the choice where the strategy already is: awareness picks the band, the rotation
 * picks within it, and the user can override.
 *
 * ⚠️ POSITIVE PHRASING ONLY, same doctrine as CRAFT_BY_TYPE and for the same
 * measured reason: a named exclusion is still a named thing and diffusion models
 * draw it. Nothing here says "not cinematic" or "no bokeh". Each entry describes
 * the light it WANTS, and the produced look loses by not being asked for.
 *
 * ⚠️ THIS IS CRAFT, NOT SUBJECT. The single hardest-won rule in this area of the
 * codebase: `CRAFT_BY_TYPE.saas` once opened "Real photographic hardware — an
 * actual screen, laptop or phone", which is a decision about what the ad SHOWS
 * stated in the block whose job is HOW IT IS MADE, and it put a laptop in every
 * software ad this repo produced. Nothing here names a subject. Light and styling
 * only.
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
     * ⚠️⚠️ THE DIRECTIONS BOUND THE SUBJECT AND LEFT THE BACKGROUND FREE — closed 2026-09-08.
     *
     * "The whole SUBJECT stays sharp" is a rule about one object in the frame, and the
     * background is most of the picture. Measured on the four ALO prompts shipped
     * 2026-09-09, every single one blurred it unprompted: "blurred concrete wall",
     * "softly blurred urban architecture", "blurred steel-and-glass storefronts",
     * "backdrop of softly blurred urban architecture in cool morning light".
     *
     * That is the whole complaint. Shallow depth of field is the single most reliable tell
     * that a picture was generated or bought from a stock library — this file's own header
     * names "too much depth-of-field falloff" as one of the three AI tells and then never
     * says anything that would prevent it. The ads the owner holds up as the bar are flat
     * against a painted wall or a plainly-lit room, with the background as legible as the
     * thing in front of it.
     *
     * ⚠️ SCOPED TO THE TWO MIDDLE FINISHES ON PURPOSE. `phone_shot` already says "everything
     * in focus front to back". `studio` is a seamless sweep with no background to resolve,
     * and `campaign` is the openly-produced look where falloff is a legitimate choice. These
     * two are the default band, so they are where the tell was actually being bought.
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

// ⚠️ FINISH_AUTO AND finishOptions() ARE GONE — 2026-09-08, owner's call. Both existed
// solely for the Creative Studio's dropdown, and that surface has been deleted. What they
// left behind was a `requested` branch no caller could reach and a list nothing rendered.
// The pick belongs to the art director now; see renderFinishMenu below.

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
 * Deliberately the two safe middles. Not `campaign`: an unstated awareness is the
 * exact case that used to default to the produced look, and defaulting to it again
 * here would reintroduce the bug through the back door.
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
 * The STARTING POINT for one ad in a set — no longer the verdict.
 *
 * ⚠️ IT STOPPED BEING THE DECISION on 2026-09-08. This used to be the only thing that ever
 * chose a finish, and measured on the live path it was choosing every one: the user surface
 * that could pass `requested` is deleted, and a chat one-off always runs at adIndex 0, so
 * "awareness picks a band, a modulo picks within it" collapsed to a fixed lookup with two of
 * the five finishes unreachable by anything.
 *
 * What survives is the half that was always sound. A rotation is deterministic and free, so
 * the same ad re-rolls to the same starting light rather than a new one, and a cohort spreads
 * across the band instead of coming back lit identically — a guarantee N concurrent art
 * director calls cannot make for themselves. renderFinishMenu states it as a place to begin.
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
 * ⚠️ THE MENU, replacing the single injected line — 2026-09-08.
 *
 * Until now exactly one finish reached the brief: awareness picked a band and a modulo
 * picked within it. Measured on the live path that meant NOBODY chose how an ad was lit.
 * The Creative Studio, which was the only surface that could pass a preference, has been
 * deleted, so `requested` was always null; a chat one-off always runs at adIndex 0, so the
 * modulo was a constant. Five finishes existed, three were reachable, and each awareness
 * stage was pinned to exactly one look forever. `studio` and `campaign` were reachable by
 * nothing at all.
 *
 * So the finish becomes what every other axis in this pipeline already is: a menu with the
 * facts attached, and the pick belongs to the model that can see the product. Same contract
 * and same shape as the shot menu — nothing is removed, the misfits are shown WITH the
 * reason they are a stretch, and the rotation survives as a starting point rather than a
 * verdict.
 *
 * ⚠️ THE REASON IS WHAT PRESERVES THE BRAKE. Before finishes existed every ad came back
 * cinematic, and `campaign` being unreachable outside most_aware is what stopped it. A wall
 * is the wrong tool once something is actually driving, but the judgement behind it is
 * still right — so it travels as the sentence explaining WHY, exactly as
 * AWARENESS_MISFIT_REASON does for shots.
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
      // ⚠️ NOT "slot in the set" — that phrase already means the assigned REGISTER, and
      // awareness.test.js guards it. Two meanings for one phrase in one brief is the exact
      // ambiguity this pipeline keeps paying for, so the light gets its own words.
      `The rotation starts this ad at "${startingPoint.id}", so a cohort does not come back `
      + "lit identically. It is a starting point, not an order: take another when this product "
      + "is better served by it.",
    );
  }
  return lines.join("\n");
}
