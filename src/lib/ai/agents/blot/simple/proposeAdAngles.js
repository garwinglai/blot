/**
 * propose_ad_angles — the ads, put to the owner before anything is planned.
 *
 * The one place a set of ads is written. Blot proposes every ad whole (angle, hook,
 * primary text, headline, and which picture it runs), the server checks the things that
 * are checkable, and what passes is recorded for the owner's go. Revisions come back
 * through the same door, so the record is always the set the owner is actually reading.
 *
 * ⚠️ THE SET IS ANGLES, NOT ADS. An angle is an argument and Blot decides how many ads
 * it takes to test it: ads sharing an `angle` label are one angle executed more than one
 * way, and `checkGrouping` holds them to one motivation, one buyer reason and one run of
 * positions. Nothing nests — the array stays flat because position is identity
 * everywhere downstream — so the grouping lives entirely in those shared fields.
 *
 * ⚠️ IT RENDERS NOTHING. The reply is Blot's, in chat, with the owner's own images shown
 * as thumbnails — same precedent as the strategy's numbers. What this returns are facts.
 *
 * ⚠️ WHAT IT WILL NOT ACCEPT IS A PICTURE BLOT MADE UP. `picture_direction` carries the
 * OWNER's words about a shot and nothing else, verified against their messages here. The
 * repo has the scar: a picture described in chat and then generated from something else
 * collects agreement for an ad that never existed. Everything Blot decides about the shot
 * is decided by the art director at render time, from the angle, where it binds.
 */

import { tool } from "ai";
import { anglesInputSchema, MAX_ANGLE_ADS } from "@/lib/ads/campaignFlow/angles/anglesSchema";
import { persistAnglesVersion, readAnglesRecord } from "@/lib/ads/campaignFlow/angles/anglesRecord";
import { draftCreatives, needsPicture } from "@/lib/ads/campaignFlow/angles/draftCreatives";
import { readOfferRecord, offerText } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { distinctiveTerms, carriesWhatItIs } from "@/lib/ads/campaignFlow/angles/saysWhatItIs";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { deriveAdCapacity } from "@/lib/ads/campaignFlow/angles/adCapacity";
import { repeatedLines, wrongPrices } from "@/lib/ads/campaignFlow/strategy/checkCopy";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";
import { runAsIsErrors } from "@/lib/ads/campaignFlow/strategy/checkStrategy";
import { adLabel, adLabelList } from "@/lib/ads/creative/adNumbering";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { ownerWords, ownerTyped, ownerReallySaid } from "./ownerQuote";
import { figuresIn, figureValue } from "@/lib/ads/creative/figures";

/** Which shared images this conversation actually has, so an ad can't name one that isn't there. */
const sharedAssetIds = (research) => new Set((research?.sections?.creatives?.shared || []).map((c) => c.asset_id).filter(Boolean));

const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The set as ANGLES, each with the positions of the ads that argue it.
 *
 * The angle is its label. Everything downstream reads the grouping off the three angle
 * fields rather than off any nesting, so this is the only place the grouping is derived.
 */
function angleGroups(ads) {
  const groups = new Map();
  ads.forEach((ad, i) => {
    const key = norm(ad.angle);
    if (!groups.has(key)) groups.set(key, { label: ad.angle, indexes: [] });
    groups.get(key).indexes.push(i);
  });
  return [...groups.values()];
}

/**
 * What an angle's own ads must agree on, and what no two angles may share.
 *
 * ⚠️ THIS REPLACED A PER-AD UNIQUENESS RULE ON angle_strategy, which was doing two jobs
 * with one check: keeping angle keys distinct (right — `deriveAngleKey` stamps
 * angle_strategy as the ad's angle key, so two angles sharing one collapse into a single
 * key and the winning-angle read reports confident nonsense) and forbidding a second
 * execution of the same argument (wrong — that is the whole point of testing an angle).
 * Splitting them is what lets an angle carry more than one ad without losing the read.
 *
 * Contiguity is checked because position is identity everywhere downstream: picture
 * directions merge by position, asset mappings bind by ad_index, and the owner is shown
 * "Angle 2 — Ad 3, Ad 4". Ads of one angle scattered through the list make every one of
 * those sentences false.
 */
function checkGrouping(ads) {
  const errors = [];
  const groups = angleGroups(ads);
  const byStrategy = new Map();

  for (const { label, indexes } of groups) {
    const first = ads[indexes[0]];
    const labels = adLabelList(indexes);

    if (indexes.length > 1) {
      if (indexes[indexes.length - 1] - indexes[0] !== indexes.length - 1) {
        errors.push(`"${label}" is argued by ${labels}, which are not next to each other. Keep an angle's ads together so the set reads as angles with their ads under them.`);
      }
      const mismatched = indexes.filter((i) => norm(ads[i].angle_strategy) !== norm(first.angle_strategy));
      if (mismatched.length) {
        errors.push(`${adLabelList(mismatched)} argue "${label}" but carry a different angle_strategy from ${adLabelList([indexes[0]])}. Every ad in an angle attacks the same motivation, so give them all ${first.angle_strategy}, or make them their own angle with its own label.`);
      }
      const reworded = indexes.filter((i) => norm(ads[i].buyer_reason) !== norm(first.buyer_reason));
      if (reworded.length) {
        errors.push(`${adLabelList(reworded)} argue "${label}" but state a different buyer_reason from ${adLabelList([indexes[0]])}. An angle has one reason this buyer acts; carry it word for word, or split these into their own angle.`);
      }
    }

    const key = norm(first.angle_strategy);
    if (byStrategy.has(key)) {
      errors.push(`"${label}" and "${byStrategy.get(key)}" both attack ${first.angle_strategy}, so the test can't tell the two angles apart and they are recorded under one angle key. Give each angle its own motivation.`);
    } else {
      byStrategy.set(key, label);
    }
  }

  return errors;
}

/**
 * Two fields that say the same words are one field, and the other one was never written.
 *
 * ⚠️ THE ANGLE NAMES THE ARGUMENT; THE HOOK IS ONE EXECUTION OF IT. Live 2026-09-21: angle
 * "$500 spent, zero sales" and hook "$500 spent. Zero sales." — the label was copied off
 * the hook, so the set had three hooks and no record of what any of them was arguing. It
 * reads as the same thing printed twice, and the angle is what every later read of the
 * results is grouped by, so the copy costs more than it looks.
 *
 * ⚠️ EXACT MATCH ONLY, once punctuation and case are set aside. A hook that echoes its
 * angle in different words is a good hook, and a fuzzy rule here would reject sets for
 * being on-message — which is the whole idea of an angle.
 */
const asWords = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function echoesAngle(ads) {
  return ads.flatMap((ad, i) => (asWords(ad.angle) && asWords(ad.angle) === asWords(ad.hook)
    ? [`${adLabel(i)}'s hook is its angle word for word ("${ad.hook}"). The angle names the argument you are testing and the hook is one way of opening it — write one of them again so the set records both.`]
    : []));
}

/**
 * Punctuation that reads as written-by-a-machine, in the copy that will run.
 *
 * ⚠️ ENFORCED HERE BECAUSE THE RENDERER MUST NOT TOUCH IT. The ads message strips nothing
 * now — an em dash rewritten between the record and the screen is an owner approving one
 * sentence and Meta running another (caught by the scenario harness 2026-09-22). So the
 * rule that used to be applied on the way out is applied on the way in, and the record
 * simply never carries one.
 */
const AI_PUNCTUATION = /[—;]/;

function machinePunctuation(ads) {
  return ads.flatMap((ad, i) => {
    const fields = [["hook", ad.hook], ["primary text", ad.primary_text], ["headline", ad.headline], ["description", ad.description]]
      .filter(([, text]) => AI_PUNCTUATION.test(String(text || "")))
      .map(([field]) => field);
    return fields.length
      ? [`${adLabel(i)}'s ${fields.join(" and ")} uses an em dash or a semicolon. Ad copy reads as written by a machine with either one in it: use a full stop, a comma, or two sentences.`]
      : [];
  });
}

/**
 * Words the owner said not to use, used.
 *
 * ⚠️ IT IS THEIR OWN LIST AND NOTHING WAS READING IT. `voice.words_to_avoid` is one of the
 * few fields in the brand kit that is an instruction rather than a fact — the owner typed
 * it to say "not in my ads" — and it reached the model as one line in a rendered block
 * among dozens. Live 2026-09-22: "Blot reads your campaign, page and numbers, then tells
 * you what to scale, kill or fix. **No guesswork.**" against a list whose second entry is
 * "Guesswork". The same shape as the buyer being overruled: the owner answered, and the
 * answer was treated as a suggestion.
 *
 * Whole words only, so "slower" survives a ban on "slow" — banning a substring would fail
 * a set for a word the owner never objected to.
 */
function usesBannedWords(ads, research) {
  const banned = (research?.sections?.brand?.voice?.words_to_avoid || [])
    .filter((w) => typeof w === "string" && w.trim().length > 2);
  if (!banned.length) return [];
  return ads.flatMap((ad, i) => {
    const copy = [ad.hook, ad.primary_text, ad.headline, ad.description].filter(Boolean).join(" ");
    const hits = banned.filter((w) => new RegExp(`\\b${w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(copy));
    return hits.length
      ? [`${adLabel(i)} uses ${hits.map((w) => `"${w}"`).join(", ")}, which the owner listed under words to avoid. Say it another way.`]
      : [];
  });
}

/**
 * An ad a cold reader cannot identify is an ad that sold nothing.
 *
 * ⚠️ NONE OF THE THREE SAID WHAT BLOT IS. Live 2026-09-22, the whole set: "You're the
 * strategist, the media buyer, and the creative team." / "Agency-level ad management
 * without the agency retainer." / "$500 spent. Zero sales." — and one primary text,
 * "Strategy, creative, and optimization in one chat that learns your business", that never
 * names the product at all. A founder scrolling past has no idea what is being sold, and
 * the product's own tagline says it in eight words: the AI agent for founders running
 * Meta ads.
 *
 * The 125-character cut is what squeezes it out: the angle plus a pain plus a call to
 * action fills the line, and "what this actually is" is the clause that goes. That is a
 * reason to write tighter, not a reason to ship an ad nobody can identify.
 *
 * Checked on the NAME because that is the half a machine can see. The brief carries the
 * other half: what it does, in words a stranger understands.
 */
function namesTheProduct(ads, research) {
  const name = research?.sections?.brand?.business?.name || research?.sections?.product?.title;
  if (!name || name.length < 2) return [];
  const said = (text) => String(text || "").toLowerCase().includes(String(name).toLowerCase());
  return ads.flatMap((ad, i) => (said(ad.primary_text) || said(ad.headline)
    ? []
    : [`${adLabel(i)} never names ${name}. Its reader is cold and this is the only thing they will see: `
      + `say what ${name} is and what it does for them, in the primary text or the headline.`]));
}

/**
 * ⚠️ AND THE HEADLINE HAS TO SAY WHAT IT IS, because the body copy is the part nobody reads.
 *
 * Live 2026-09-22 both ads in a set named the platform exactly once each, in `primary_text`.
 * The headlines read "Which ads pay for themselves?" and "The next move, made for you" — fine
 * for somebody who already knows the product, and to a cold founder "ads" could be Google,
 * TikTok or a spreadsheet. The rule above passes them, because the brand name is in the body.
 *
 * The headline is checked and not the primary text: on a feed ad the picture and the headline
 * are what a scroller is guaranteed to see. The picture is held to the same bar one step
 * later, where its words exist (see draftCreatives).
 */
/**
 * ⚠️ THE HOOK IS DRAWN AT DISPLAY SIZE NOW, SO IT HAS A CEILING THAT COPY DOES NOT.
 *
 * Not a Meta limit — Meta stopped enforcing on-image text in 2021 and none of it applies to
 * the picture. This is typography: the line is set as the largest thing in a 4:5 frame that a
 * phone shows about four hundred pixels wide, and past two lines at that size it is no longer
 * read at a glance, which is the only thing a feed gives it.
 *
 * ⚠️ AND IT IS DELIBERATELY LOOSE, because the rule above it is clarity over brevity. The
 * lines that shipped ran 45-56 characters and set fine. This only catches a hook that could
 * not be drawn at all, so it sits well clear of a good long one rather than pulling every
 * hook toward a fragment — the 48-character cap the cohort pass used was written for blunt
 * stats ("50% OFF") and would reject every hook in every set these dogfoods produced.
 */
const HOOK_DRAWABLE_MAX = 90;

function hookFitsThePicture(ads) {
  return ads.flatMap((ad, i) => (String(ad.hook || "").length <= HOOK_DRAWABLE_MAX
    ? []
    : [`${adLabel(i)}'s hook is ${String(ad.hook).length} characters and it is what gets set on the picture, `
      + `at the largest size in the frame. Past about ${HOOK_DRAWABLE_MAX} it cannot be drawn and read at a `
      + "glance. Keep the whole thought and cut it to its shortest honest form — do not trade the meaning "
      + "away for the length."]));
}

function headlineSaysWhatItIs(ads, research) {
  const terms = distinctiveTerms(research);
  if (!terms.size) return [];
  return ads.flatMap((ad, i) => (carriesWhatItIs(ad.headline, terms)
    ? []
    : [`${adLabel(i)}'s headline ("${ad.headline}") does not say what is being sold. `
      + "On a feed the picture and the headline are all a stranger is guaranteed to read, and the body copy "
      + "is where this one left it. Name the thing itself in the headline, in the words this business uses "
      + "for it — not the category everybody in the category could claim."]));
}

/**
 * An angle in the brand kit's own words is a line Blot read, not an argument it made.
 *
 * ⚠️ THE KIT IS WHERE EVERY DOGFOOD'S ANGLES WERE COMING FROM. Traced 2026-09-22 across
 * five runs — every angle mapped to a pain point or a voice example, in its own wording:
 *
 *   "The whole marketing team, in one chat"  <- voice: "An entire marketing team, One AI chat."
 *   "$500 spent, zero sales"                 <- pain:  "$500 spent, no conversions"
 *   "Know when to kill"                      <- pain:  "Not knowing when to scale, pause, or kill"
 *   "Not generic AI slop"                    <- voice: "no AI slop"
 *
 * The brief has said THE BRAND KIT IS EVIDENCE, NOT A MENU OF ANGLES since 2026-09-21 and
 * it changed nothing, because the list is right there and it is a good list. Same lesson
 * as every other one this file has learned: an instruction competing with its own context
 * loses. So the copy is caught instead of discouraged.
 *
 * ⚠️ IT CATCHES THE WORDING, NOT THE SUBJECT. An angle about the $500 pain is a fine angle
 * — that pain is real and the owner wrote it down because it matters. What is not fine is
 * the angle LABEL being the pain point's own sentence, because then nothing turned a topic
 * into an argument. Three shared meaningful words is the bar, so a angle that merely covers
 * the same ground passes and one that transcribes it does not.
 */
const STOP = new Set(["the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with", "your", "you", "their", "it", "is", "are", "no", "not", "one", "that", "this", "at", "as", "be", "by", "from", "my", "our", "we", "they", "when", "what", "how", "all", "every", "each", "into", "out", "up", "down", "again", "more", "most", "just", "only", "then", "than", "so", "but", "if"]);

/**
 * ⚠️ STEMMED, BECAUSE THE COPY IS NEVER EXACT. "Know when to kill" against "not knowing
 * when to scale, pause, or kill an ad" shares nothing at all on raw words — `know` and
 * `knowing` are different strings — and that angle shipped twice. Crude on purpose: this
 * is deciding whether one short phrase is another one back again, not parsing English.
 */
const stem = (w) => w.replace(/(ings?|ed|es|s)$/, "") || w;

const meaningful = (text) => new Set(
  String(text || "").toLowerCase().replace(/[^a-z0-9$ ]+/g, " ").split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem),
);

/**
 * Every ad-ready line the kit hands over: what hurts, and how they sound saying it.
 *
 * ⚠️ THE TAGLINE AND THE VALUE PROPS CAME OUT 2026-09-23, BECAUSE NAMING WHAT YOU SELL
 * IS NOT TRANSCRIPTION.
 *
 * This check exists to stop an ANGLE being copied off a finished problem statement. A
 * tagline is not that — it is the shortest true sentence about what the product does, and
 * an ad for an AI that runs Meta ads has to be allowed to say "AI" and "Meta ads".
 *
 * Blot's own tagline is "The AI agent for founders running Meta Ads". Stemmed, that shares
 * {ai, meta, ad} with almost any honest mechanism line — three words, which is exactly the
 * threshold — so the whole mechanism half of the angle space was being rejected as a copy.
 * Live 2026-09-23 the set came back with two pain angles and one effort angle and nothing
 * that said what the product actually does, on an account whose first value prop is
 * "Automates Meta ad campaign planning, building, and management".
 *
 * What stays is what the check was written for: the pain points (a menu of finished
 * problems) and the voice examples (sentences the owner already wrote).
 */
function kitLines(research) {
  const brand = research?.sections?.brand || {};
  return [
    ...(brand.buyer?.pain_points || []),
    ...(brand.voice?.examples || []),
  ].filter((t) => typeof t === "string" && t.trim());
}

const SHARED_WORDS = 3;

export function echoesBrandKit(ads, research) {
  const lines = kitLines(research).map((line) => ({ line, words: meaningful(line) }));
  if (!lines.length) return [];
  const seen = new Set();
  const out = [];
  for (const [i, ad] of ads.entries()) {
    /**
     * ⚠️ HEADLINES TOO. With angle and hook checked, the next run put the kit's line in the
     * headline instead: "Your whole ad team, one AI chat" against the voice example "An
     * entire marketing team, One AI chat." The copy does not stop being a copy because it
     * moved down the ad.
     *
     * Not primary_text: that is where brand language BELONGS, and it is the one field long
     * enough to say the same thing a second way without it being a transcription.
     */
    for (const [field, text] of [["angle", ad.angle], ["hook", ad.hook], ["headline", ad.headline]]) {
      const words = meaningful(text);
      /**
       * Three shared words, OR a short label whose every meaningful word is already in the
       * line. "Know when to kill" carries two real words and both are theirs — a label
       * that short cannot reach three, and it is the most copied one there is.
       */
      const hit = lines.find((l) => {
        const shared = [...words].filter((w) => l.words.has(w)).length;
        return shared >= SHARED_WORDS || (words.size >= 2 && shared === words.size);
      });
      if (!hit || seen.has(`${field}:${hit.line}`)) continue;
      seen.add(`${field}:${hit.line}`);
      out.push(
        `${adLabel(i)}'s ${field} is the brand kit's own line back again ("${text}" against "${hit.line}"). `
        + "The kit records what this business knows about its buyer; it is not a list of arguments to pick off. "
        + "Work out what that pain is really about for THIS buyer and name it in your own words.",
      );
    }
  }
  return out;
}

/**
 * What doesn't hold up, as sentences Blot can act on. Empty when the set is sound.
 *
 * Deliberately short. A schema that rejects a set for a sentence one word too long loses
 * the whole thing, and the owner is the judge of the copy — these are the errors the
 * owner cannot see: an image that isn't theirs, two angles arguing the same case, an
 * angle whose own ads disagree about what it argues, a direction attributed to them that
 * they never gave.
 */
export function checkAngles({ ads, research, transcript, offer = null, overCeilingReason = null }) {
  const errors = [];
  const available = sharedAssetIds(research);
  const said = ownerWords(transcript);

  ads.forEach((ad, i) => {
    const label = `Ad ${i + 1}`;
    if (ad.creative_source === "owner_asset" && !ad.asset_id) {
      errors.push(`${label} runs one of their finished ads, so it needs that image's asset_id.`);
    }
    if (ad.asset_id && !available.has(ad.asset_id)) {
      errors.push(`${label} names asset ${ad.asset_id}, which they have not shared in this conversation. Use one they shared or generate the picture.`);
    }
    // ⚠️ THE QUOTE GATE. A direction they never gave is honored literally at render time,
    // so an invented line here becomes a real ad nobody asked for.
    const asked = typeof ad.picture_direction === "string" ? ad.picture_direction.trim() : "";
    if (asked && !ownerReallySaid(said, asked)) {
      errors.push(`${label}'s picture_direction is not something the owner said. Leave it empty unless they asked for a specific picture, and copy their words when they did.`);
    }
  });

  /**
   * ⚠️ GOING OVER IS ALLOWED; GOING OVER IN SILENCE IS NOT. This is the only "blocking"
   * rule here that is not about a fact the owner cannot check — and it blocks BLOT, never
   * the owner's choice: the set is accepted the moment a reason comes with it, whatever
   * the reason says. It was a line in the brief asking Blot to say so in its message,
   * which stopped being possible when the message became assembled, and the next dogfood
   * shipped 3 ads on a 2-ad budget under an opening that argued for two.
   */
  if (overCapacity(research, ads.length) && !String(overCeilingReason || "").trim()) {
    errors.push(
      `This set is bigger than ${deriveAdCapacity(research)?.max_ads} ads, which is what the budget reads. `
      + "That is your call to make, but it has to be argued on what the owner gets back. Meta concentrates "
      + "delivery on the ads it likes early rather than splitting the budget evenly, so an extra ad rarely "
      + "costs results — it costs the READ, and the owner pays for a picture nobody will learn from. "
      + "So over_ceiling_reason has to say why the extra ad is worth more than the ad it makes unreadable, "
      + "for THIS campaign. Not how the set is distributed, and not what running more ads means: those "
      + "describe the choice instead of defending it. If there is no such reason, send a smaller set.",
    );
  }

  return [...errors, ...runAsIsErrors(ads, research?.sections), ...wrongPrices({ ads }, research?.sections?.product), ...checkGrouping(ads), ...checkLengths(ads), ...echoesAngle(ads), ...echoesBrandKit(ads, research), ...namesTheProduct(ads, research), ...headlineSaysWhatItIs(ads, research), ...hookFitsThePicture(ads), ...usesBannedWords(ads, research), ...machinePunctuation(ads), ...repeatedLines({ ads }), ...inventedFigures(ads, research, { offer, typed: ownerTyped(transcript) })];
}

/**
 * A number in the copy that nothing about this business says.
 *
 * ⚠️ THE GATE DOWNSTREAM AUTHORIZES WHATEVER THIS STEP WRITES, so a figure invented
 * here is never questioned again. `artDirectAd` builds its `allowedFigures` from
 * `figuresInPrompt(headline, ...)` — and the headline it is handed IS this step's hook.
 * Live 2026-09-24, ad 3's hook read "The last agency quote you got was $3,000 a month."
 * The art director read $3,000 as one of the advertiser's own facts, lettered it into the
 * frame twice, and the figure stripper had nothing to strip. The fabrication had
 * authorized itself one step earlier, which is why the check belongs here.
 *
 * ⚠️ AND IT WAS ASSERTED AS A FACT ABOUT THE READER. Not "agencies charge $3,000" —
 * "the quote YOU got". The avatar has actually been quoted by agencies, so they are the
 * one person who knows the number is made up, at the exact moment the product is being
 * auditioned. Same class as every claim in [[project_on_image_words_unchecked]].
 *
 * ⚠️ ONE CHECK, AND A NARROW ONE. A figure is money, a percentage or a multiple
 * (`figuresIn`) — "7 days", "3 ad sets" and "24/7" are not figures and are never touched.
 * It compares against everything the advertiser actually has: their product, their brand,
 * their own website, the offer they agreed, and anything they typed in this conversation.
 * It says nothing about whether the copy is any good.
 */
function inventedFigures(ads, research, { offer = null, typed = "" } = {}) {
  const s = research?.sections || {};
  // ⚠️ NOT `economics`. Those are OUR benchmarks — a modelled cost per result is not a
  // fact this advertiser may print, so admitting them would widen the list the wrong way.
  const theirs = new Set(
    figuresIn(
      JSON.stringify(s.product ?? ""),
      JSON.stringify(s.brand ?? ""),
      JSON.stringify(s.page ?? ""),
      typeof offer === "string" ? offer : "",
      typed,
    ).map(figureValue),
  );

  const named = [...new Set(figuresIn(
    JSON.stringify(s.product ?? ""), JSON.stringify(s.brand ?? ""), typeof offer === "string" ? offer : "",
  ))].slice(0, 6);

  return ads.flatMap((ad, i) => {
    const invented = [...new Set(figuresIn(ad?.hook, ad?.primary_text, ad?.headline, ad?.description))]
      .filter((f) => !theirs.has(figureValue(f)));
    if (!invented.length) return [];
    const list = invented.map((f) => `"${f}"`).join(", ");
    return [
      `${adLabel(i)} puts ${list} in front of the reader and nothing about this business says that number `
      + "— not the product, not their site, not the offer, not anything they typed here. This buyer has "
      + "really been quoted by agencies and really knows their own numbers, so an invented one is the "
      + "line that loses them. "
      + (named.length
        ? `Use a figure they actually have (${named.join(", ")}) or make the point without one.`
        : "Make the point without a figure, or ask the owner for the real one."),
    ];
  });
}

/**
 * Said back when the set is bigger than the budget can read, so the message has to own it.
 *
 * The ceiling is in the prompt already; this catches the turn where it was written past
 * anyway. It reports rather than refuses — a set of five on a budget for three is a
 * defensible call and a silent one is not.
 */
export function overCapacity(research, adCount) {
  const capacity = deriveAdCapacity(research);
  if (!capacity || adCount <= capacity.max_ads) return null;
  // ⚠️ THE MESSAGE ALREADY SAYS THE SET GOES OVER (capacityLine renders it), so what is
  // asked for here is the half only Blot has: why it was worth it. It used to say "say
  // that in your message", which stopped being possible when the message became assembled.
  return `You wrote ${adCount} ads and this budget reads about ${capacity.max_ads}. The message will say the set goes over and what that costs the read — put WHY it is worth it in your \`opening\`, in a sentence. Or call propose_ad_angles again with a smaller set.`;
}

/**
 * Copy that Meta will cut off before the reader gets to the point.
 *
 * ⚠️ THE STEP THAT WRITES THE COPY HAD NO LENGTH RULE AT ALL. `META_LIMITS` has been the
 * single source of truth since the day an owner ruled "all text generated should fit
 * within the screen showing", and the creative phase enforces it — but the chat path
 * writes `primary_text` straight onto the ad through `agreed_copy`, and nothing here
 * measured it. Live 2026-09-21: 367 characters against a 125-character cut, so two thirds
 * of the argument sat behind "See more".
 *
 * `display_max`, not `api_max`: the ad would ship either way, which is exactly why the
 * shippable limit never caught this. The number that matters is where a person stops
 * being able to read it.
 */
function checkLengths(ads) {
  const over = (field) => ads
    .map((ad, i) => ((ad[field] || "").length > META_LIMITS[field].display_max ? { i, len: ad[field].length } : null))
    .filter(Boolean);

  const NAMES = { primary_text: "primary text", headline: "headline", description: "description" };
  return ["primary_text", "headline", "description"].flatMap((field) => {
    const bad = over(field);
    if (!bad.length) return [];
    const name = NAMES[field];
    const each = bad.map(({ i, len }) => `${adLabel(i)} (${len})`).join(", ");
    return [`The ${name} on ${each} is longer than the ${META_LIMITS[field].display_max} characters Meta shows before cutting it off, so the rest is written for nobody. Rewrite each one to land the whole point inside that.`];
  });
}

/**
 * What the tool hands back to the model. The owner's message is NOT written from this:
 * runBlot assembles it from the record (renderAdsDocument) and discards the model's text,
 * so `say_to_user` asks for one sentence rather than a reprint Opus would spend a minute on.
 *
 * ⚠️ A TOOL RESULT IS THE ONLY CHANNEL A TURN HAS TO ITS OWN WORK. [ADS] carries the whole
 * set for every LATER turn, but it is built from the record at the TOP of a turn, before
 * this tool has written one — so on the single turn where the owner is shown these ads for
 * the first time, [ADS] is empty. Anything the message must print and the model did not
 * itself write has to come back here or it does not exist.
 *
 * That is why the drafted pictures come back in full rather than as a count. They are
 * written server-side (planCohortBriefs + artDirectAd), the model never sees them
 * otherwise, and the image prompt is the exact text that makes the picture — so a set
 * shown without it collects agreement for an instruction nobody read, which is the bug
 * `propose_ad_scenes` was deleted for. Pure.
 */
export function anglesResult({ record, ads, drafts = {}, research }) {
  const theirs = ads.map((a, i) => (a.creative_source === "owner_asset" ? i : null)).filter((i) => i !== null);

  const picture = (ad, i) => {
    if (!needsPicture(ad)) return "their own finished image, running exactly as it is — say so and show its thumbnail";
    if (!drafts[i]?.image_prompt) {
      // ⚠️ A DRAFT THAT DID NOT COME BACK IS ART-DIRECTED AT RENDER TIME. There is no
      // prompt to show, and the message must say that rather than invent one.
      return "a new picture, designed when it renders — there is no prompt for this one, so do not write one";
    }
    return { words_on_the_picture: drafts[i].overlay_text || null, image_prompt: drafts[i].image_prompt };
  };

  return {
    recorded: true,
    version: record?.current || null,
    ad_count: ads.length,
    // The set as the owner is about to read it: angles, each with its ads under it, each
    // ad whole. Handed back rather than left to the model's memory of writing it — see
    // the header, and `say_to_user`.
    angles: angleGroups(ads).map(({ label, indexes }) => ({
      angle: label,
      why_this_buyer_acts: ads[indexes[0]].buyer_reason,
      ads: indexes.map((i) => ({
        ad: adLabel(i),
        hook: ads[i].hook,
        primary_text: ads[i].primary_text,
        headline: ads[i].headline,
        description: ads[i].description || null,
        picture: picture(ads[i], i),
      })),
    })),
    runs_their_own: theirs.length ? adLabelList(theirs) : null,
    // ⚠️ A NOTE, NEVER A REFUSAL. The owner has the final say on their own campaign and
    // Blot is allowed to argue for a bigger set — what it is not allowed to do is ship one
    // over the ceiling without telling them. A fix_these here would block the set instead,
    // which is the gatekeeping this repo does not do.
    over_capacity: overCapacity(research, ads.length),
    say_to_user:
      "The owner is shown this set as recorded, every ad and picture in full with your opening, so do not "
      + "print the ads or the image prompts yourself. Reply with one short sentence and end the turn.",
  };
}

export function createProposeAdAnglesTool(ctx) {
  return tool({
    description:
      "Record the ads you are putting to the owner: every ad's angle, hook, primary text, headline and which "
      + `picture it runs. Pass the whole set, including on a revision, up to ${MAX_ANGLE_ADS} ads. Returns the `
      + "set as recorded, or fix_these when something doesn't hold up. It is kept only when recorded is true.",
    inputSchema: anglesInputSchema,
    execute: async ({ ads, opening, over_ceiling_reason: overCeilingReason, change_summary: changeSummary }) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) {
        return JSON.stringify({ recorded: false, fix_these: ["No product is in focus for this campaign."] });
      }
      try {
        const research = readResearch(ctx.conversation, { productId });
        const offer = offerText(readOfferRecord(ctx.conversation, { productId }));
        const fixThese = checkAngles({ ads, research, transcript: ctx.history || [], offer, overCeilingReason });
        if (fixThese.length) {
          await recordCheckRejection({ supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation, tool: "propose_ad_angles", errors: fixThese });
          return JSON.stringify({ recorded: false, fix_these: fixThese });
        }

        /**
         * ⚠️ THE PICTURES ARE DIRECTED NOW, NOT AT RENDER TIME. Owner call 2026-09-21: the
         * owner approves or changes the shot BEFORE money is spent making it, which only
         * works if what they read is what runs. `draftCreatives` runs the real art
         * director on the real context and the prompt it returns is written onto the box
         * as `approved_scene`, which generation uses verbatim.
         *
         * This is the slow part of the step and it is slow on purpose. Best-effort: an ad
         * with no draft is art-directed at render time exactly as before, so a timeout
         * costs the preview, never the ad.
         */
        try {
          ctx.emitSSE?.({ type: "thinking", step: "Drawing up the pictures..." });
        } catch { /* the stream may already be closed */ }
        const drafts = await draftCreatives({
          supabase: ctx.supabase, userId: ctx.userId, product: { id: productId }, ads,
          // ⚠️ THE PROMOTION REACHES THE PICTURE, which is the whole reason it is asked
          // before the ads rather than after them. A discount the owner agreed to is a
          // thing the frame may say; without this the art director sees no offer and the
          // one lever with the most pull on a hook never appears in the image. Read once,
          // above: the check and the picture must agree on what the owner agreed to.
          offer,
          // The same bar the headline is held to, for the other surface a stranger reads.
          saysWhatItIs: distinctiveTerms(research),
        });

        const saved = await persistAnglesVersion({
          supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation,
          productId, ads, drafts, opening, overCeilingReason, changeSummary,
        });
        if (!saved.persisted) {
          return JSON.stringify({ recorded: false, fix_these: ["The ads could not be saved. Call propose_ad_angles again."] });
        }

        const record = readAnglesRecord(ctx.conversation, { productId });
        return JSON.stringify(anglesResult({ record, ads, drafts, research }));
      } catch (err) {
        console.error("[proposeAdAngles] failed:", err?.message || err);
        return JSON.stringify({ recorded: false, fix_these: ["Recording the ads failed. Call propose_ad_angles again."] });
      }
    },
  });
}
