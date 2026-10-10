/**
 * inspectAdImage — look at a finished ad and answer whether it is BROKEN.
 *
 * ⚠️ WHY THIS EXISTS, and why it is not another prompt tweak. Dogfooding on
 * 2026-08-15 ran the SAME code over the same three angles twice, minutes apart.
 * Run one produced an automation ad with the headline shrunk inside a phone
 * mockup and a guarantee ad covered in invented browser text ("Crodteshaoliso",
 * "Bxo/Tiita") with a label printed twice. Run two produced the best automation
 * ad of the day and a clean guarantee ad with real words and no invented figures.
 *
 * Nothing changed but the roll. Run-to-run variance turned out to be LARGER than
 * the difference between any two versions of the prompt tested that day, which
 * means prompt work cannot fix it: tuning moves the average, and a user never
 * sees the average. They see the one ad they got.
 *
 * So this does not try to make ads better. It catches the ones that came out
 * broken, so the pipeline can roll again for that ad alone.
 *
 * WHAT IT JUDGES, and the line it will not cross: only defects that are
 * VERIFIABLE by looking. A misspelling is a fact. A cropped word is a fact. A
 * competitor's wordmark is a fact. Whether an ad is *good* is not, and asking a
 * model to score taste would add a second lottery on top of the first — so this
 * never scores composition, never ranks two working ads, and never rejects an ad
 * for being ugly. Which creative performs is a question only the platform can
 * answer, with real money, which is what the campaign's ad set is for.
 *
 * ⚠️ IT FAILS OPEN, BY CONTRACT. Every error path returns "usable". A quality
 * check that can block a campaign is worse than the defect it catches: a broken
 * ad is one bad impression, a gate that wrongly rejects everything is a product
 * that cannot ship an ad at all. Timeout, malformed response, no image, no key —
 * all of it means "let it through".
 *
 * Pure of side effects; one vision call, no writes.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";

const TIMEOUT_MS = 25000;

/**
 * Each defect is a separate boolean rather than one "is it fine" verdict, and
 * that is deliberate: a single judgement invites the model to average across
 * problems and pass an ad that is 80% fine, when one misspelled word makes it
 * 0% shippable. Separate findings also tell the caller WHY, which is what makes
 * a regeneration targeted rather than a reroll in the dark.
 */
export const adImageInspectionSchema = z.object({
  /**
   * ⚠️ THE CARVE-OUT WAS THE HOLE. It read "ignore text that is deliberately blurred
   * or too small to resolve", and a model deciding whether lettering was MEANT to be
   * unreadable is guessing at intent rather than reporting what it sees. Live
   * 2026-09-10, a shipped ad for an ads product carried the words "Ellegible headline
   * with a coffee butrmu tare." in a nested card. Every one of those is a misspelling
   * this field exists to catch, and the gate waved them through as background texture.
   *
   * The test is now legibility, not supposed intent: if you can make out the letters
   * well enough to say what they are, they are in scope.
   */
  garbled_text: z.boolean()
    .describe("TRUE if any visible word is misspelled, nonsensical, or made of letter-like shapes that do not form a real word. This includes small background lettering on browser tabs, spreadsheets, signs and packaging. THE TEST IS WHETHER YOU CAN READ IT, NOT WHETHER IT LOOKS INTENTIONAL: if you can make out the letters well enough to transcribe them, judge them, however small or incidental the lettering is and however much it looks like filler. Only ignore marks you genuinely cannot resolve into letters at all — a grey rule, a band of tone, a blur with no letterforms in it."),
  // ⚠️ IT ANSWERED TRUE WHILE EXPLAINING WHY IT WAS FALSE. Live 2026-08-15 on a
  // Lolliday ad: "the HAPPY BIRTHDAY banner is cut off at the right edge, but this
  // is part of the depicted scene, not the ad's own designed copy — however, the
  // ad's own designed copy appears fully intact. No defect found in ad copy." It
  // still returned TRUE and bought a reroll nobody needed. Same shape as the
  // headline_present slip: the scope was stated, understood, and then not applied.
  // Naming the answer for the out-of-scope case is what closes it — a rule that
  // only says what is IN scope leaves the model to infer the rest under a boolean
  // that defaults toward caution.
  cropped_text: z.boolean()
    .describe("TRUE if any of the ad's OWN DESIGNED COPY — the headline, a button label, a callout, or the advertiser's mark — is cut off by the frame edge or clipped so it cannot be read in full. Text belonging to the depicted SCENE is out of scope: notes, papers, screens, banners and signs running past the edge of a photograph are normal composition. If the only clipped text is scene text, the answer is FALSE."),
  duplicated_text: z.boolean()
    .describe("TRUE if the same word or phrase is printed twice in the frame when it clearly should appear once — for example the same status label rendered both as a list item and again as a pill."),
  // ⚠️ THE ADVERTISER'S OWN SUBJECT IS NOT A FOREIGN BRAND. This fired on the word
  // "Meta" in a Blot ad headlined "Fire your Meta ads agency" — correct by the old
  // wording and wrong in every way that matters, because Blot IS a Meta ads tool
  // and every ad it runs names Meta. Left alone it bought a reroll on nearly every
  // creative for the account, at 1.22x image spend, and could never converge: the
  // "defect" is in the approved headline. A company the ad is legitimately ABOUT —
  // the platform it runs on, the tool it replaces, the marketplace it sells through
  // — is the subject, not a leak.
  foreign_brand: z.boolean()
    .describe(`TRUE if a company OTHER than the advertiser is identifiable in the frame by name, wordmark or logo — including inside a depicted screen or on a device bezel — AND the ad gives no reason for it to be there. The advertiser is named in the request; its own mark is expected. So is any company named in the ad's own headline or approved copy, or listed as a company this ad is legitimately about: an advertiser whose product works with a platform will name that platform, and that is the subject of the ad rather than a defect. A finding is an UNRELATED company's mark that simply turned up — a competitor's logo on a laptop lid, a stock wordmark on a coffee cup.`),
  // ⚠️ ADDED 2026-08-15 AFTER A CLEAN PASS ON A BROKEN AD. A "Budget Leak Report"
  // card shipped with three pill labels reading "#795DA5" — the advertiser's own
  // secondary colour, typeset as copy, because a hex code reaching a text-rendering
  // model is just a string. The gate passed it and was right to under its old
  // schema: every glyph is perfect. But no advertiser has ever wanted a colour
  // value printed in their ad, which makes it as objectively wrong as gibberish,
  // and the prompt-side fix deserves a net under it.
  // ⚠️ WIDENED 2026-08-16 AFTER A SHIPPING-BLOCKER PASSED CLEAN. A live Blot ad
  // rendered its headline as "Fire your Meta ads agency in three staggered
  // highlight blocks" — the art direction ("the headline in staggered violet
  // highlight blocks, upper-left") typeset as the ad's own copy. Every word is
  // spelled correctly and nothing repeats, so garbled_text and duplicated_text
  // both pass; the old spec_leak wording named hex codes and component names and
  // did not reach a LAYOUT instruction. Same family as the "Progress bar" caption:
  // the instruction itself got drawn.
  // ⚠️ WIDENED AGAIN 2026-08-16 — A BLANK SHIPPED. A live Lolliday ad rendered
  // "Custom party design. Starting packages from ____." with a literal underscore
  // rule where the price belongs. The gate passed it and was right to under the
  // old wording: every word is spelled correctly, nothing repeats, there is no hex
  // code, no component name, and no art direction. A placeholder is a FOURTH kind
  // of leak — the template's own blank, drawn instead of filled. It is as
  // objectively broken as gibberish and reads worse, because it looks deliberate.
  // ⚠️ WIDENED A THIRD TIME 2026-08-17 — AN EMPTY BLOCK IS A PLACEHOLDER TOO. A
  // live Blot ad set "Fire your Meta ads agency." in violet highlight blocks and
  // drew a THIRD block below it with nothing inside. Every kind above looks for
  // placeholder text, and an empty container has none, so it passed clean. It is
  // the same defect wearing no clothes: a shape drawn to hold copy that never
  // arrived, and it reads as a design mistake to anyone who sees it.
  // ⚠️ WIDENED A FOURTH TIME 2026-08-17 — AND THE FOURTH ONE IS NOT EMPTY. A live
  // Blot ad drew a campaign panel with a row labelled "Audience" beside a white
  // pill holding three tiny icons and nothing else, and a row labelled "Budget
  // Set" beside a pill holding a lone "$". Kind (5) missed it because neither box
  // is blank — each has SOMETHING in it. But a label promises a value, and an
  // icon or a naked currency symbol is not one. This is the shape the interface
  // registers keep producing, so the test now reads the label-and-value pair
  // rather than looking for emptiness.
  spec_leak: z.boolean()
    .describe("TRUE if any visible text is instruction or specification rather than words meant for a reader, OR a container is drawn for copy that never arrived. Six kinds: (1) a technical value — a hex colour code such as #795DA5, an RGB triplet, a pixel dimension, a font name used as a label; (2) the name of a UI component standing in for its content — a bar captioned \"progress bar\", a field captioned \"campaign name\"; (3) ART DIRECTION rendered as copy — words describing the design itself, such as \"in staggered highlight blocks\", \"upper-left\", \"on a charcoal field\", \"bold type\", appearing in or appended to the headline or any label; (4) an UNFILLED PLACEHOLDER standing where a real value belongs — a blank underscore rule such as \"from ____\", empty brackets, \"XX\", \"$XX\", \"[price]\", \"Lorem ipsum\"; (5) an EMPTY TEXT CONTAINER — a highlight block, chip, pill, button or label box that matches the styling of others carrying words but is itself blank, most often trailing the end of a headline; (6) a LABELLED FIELD WITH NO VALUE — a row that names something (\"Audience\", \"Budget Set\", \"Campaign Name\") sitting beside an input, pill or box that shows no value for it. A lone currency symbol, a bare unit, or a couple of icons is NOT a value: a \"Budget Set\" row whose box contains only \"$\", or an \"Audience\" row whose box contains only small figures, is a field the design promised to fill and did not. Judge (5) and (6) only when the shape clearly belongs to a set of text-bearing elements; a plain rectangle used as decoration, a colour field, a progress bar, or an icon that genuinely stands alone is NOT a finding. Real copy that happens to contain a number, a price or a percentage is NOT a finding either."),
  // ⚠️ IT TALKED ITSELF INTO A MISMATCH. Validating on 2026-08-15 the gate wrote
  // "the required headline is 'Meta campaigns in 60 seconds.' but the ad reads
  // 'Meta campaigns in 60 seconds.' — actually this matches; however..." and
  // returned FALSE anyway, costing a reroll on a good ad. Asking for an exact
  // string match against a PICTURE invites that: line breaks, capitalisation and
  // a full stop are all design decisions, not errors. So the test is the wording,
  // and a match is the default when the words are there.
  headline_present: z.boolean()
    .describe("TRUE if the required headline's WORDING appears in the image and is fully legible. Line breaks, capitalisation, and punctuation are the designer's choice — a headline set across two lines, in capitals, or with a full stop added or dropped still matches. Answer FALSE only when words are genuinely missing, changed, or unreadable. If no headline was required, answer TRUE."),
  // ⚠️ THE PROMPT RULE HAS BEEN REWRITTEN THREE TIMES AND STILL MISSES. The art
  // director is told plainly that figures in the frame must be the advertiser's
  // own, and where the facts carry none the interface speaks in words and shapes.
  // It was tightened after "ROAS 4.1x / Spend $1,240 / Revenue $5,084" (2026-08-11),
  // reversed and tightened again after "$4,840 recovered" (2026-08-13), rephrased
  // positively after it summoned "No figures, no percentages" into a scene
  // (2026-08-15) — and a live Blot ad still rendered "CPR: $18.40 ↑" on 2026-08-17.
  //
  // That is the same ~25% miss rate that made punctuation deterministic. An
  // unsubstantiated performance figure in a paid ad is a Meta policy problem and a
  // false claim about the advertiser's own results, so it gets a net under it
  // rather than a fourth rewrite. The caller passes every figure the prompt
  // legitimately carried; anything else in a depicted screen is invented.
  invented_figure: z.boolean()
    .describe("TRUE if a currency amount, percentage or multiplier appears INSIDE a depicted screen, dashboard, app, chart or report in the image and is NOT one of the allowed figures listed in the request. Allowed figures are the advertiser's real numbers and are always fine. Judge only figures rendered as part of a depicted interface or document — a number in the ad's own headline or caption is out of scope, and so are non-monetary counts that describe progress or position rather than performance, such as \"Day 4 of 14\", \"Step 2\", a date or a time. If the request lists no allowed figures, then ANY currency amount, percentage or multiplier inside a depicted interface is a finding."),
  // ⚠️ THE ONE HALF OF "DOES THIS AD WORK" THAT IS A FACT. This file will not score
  // taste and must not start — but whether a stranger can tell WHO is advertising is
  // as verifiable by looking as foreign_brand, which asks the same question about
  // everybody else. It is deliberately the narrow half.
  //
  // Live 2026-08-18: a pain-angle ad shipped as "Still losing money on Meta ads?" in
  // coral on a violet square, the bottom 40% of the frame empty, and the only brand
  // signal a small logo MARK with no wordmark — which renders at feed scale as an
  // unidentifiable dark blob. Someone scrolling past could not name the advertiser
  // afterwards, and the entire answer to the question lived in the caption.
  //
  // A reroll fixes this: the scene already asks for the mark, and the correction
  // asks for the name set as type instead.
  advertiser_unidentifiable: z.boolean()
    .describe("TRUE if nothing in the frame tells a reader WHICH company is advertising. The advertiser is named in the request. A finding means its name appears nowhere as legible type AND no logo in the frame is clear enough to identify it — a mark reduced to an abstract shape or blob, a wordmark too small or too low-contrast to read, or no brand element at all. Answer FALSE whenever the advertiser's name is legible anywhere in the frame, or its logo is rendered clearly enough to recognise; a deliberately small but crisp corner logo is fine, and so is a name that appears only inside a depicted screen. This is about identification alone, never about whether the ad is good, well composed, or persuasive."),
  // ⚠️ NO max(). A tight ceiling here fails the WHOLE object and loses every
  // boolean with it — which is exactly what happened on the first validation run:
  // the one ad with genuine gibberish came back schema-invalid, the gate failed
  // open by contract, and the defect shipped. The same trap is already documented
  // on direction_summary in artDirectAd. Length is trimmed after validation, where
  // overshooting costs a truncated sentence instead of the entire inspection.
  // ⚠️ THE ONE DEFECT THAT ONLY EXISTS WHEN THE OWNER ASKED FOR SILENCE, and the reason it
  // is here: live 2026-08-18 an owner said "no text images" on two consecutive turns and got
  // a rendered storefront both times. Every other check on this list would have passed it —
  // the lettering was crisp, correctly spelled, fully inside the frame, and belonged to the
  // advertiser. Nothing in the pipeline was asking whether it should be there at all.
  unwanted_text: z.boolean()
    .describe("TRUE if the frame carries DESIGNED AD TEXT when the request states this ad carries none — a headline, caption, callout, price label or button set as type over the picture, a navigation or menu bar, or a brand name or wordmark placed as a signature. Lettering that belongs to the photographed world is out of scope and is NOT a finding: a street sign, a shop front across the road, a book spine, a printed label on a real object in the scene. Judge only lettering that was added to make the picture an ad. If the request does not state that this ad carries no text, answer FALSE."),
  notes: z.string().optional()
    .describe("One short sentence naming what you saw, quoting the offending text where there is any. Only when something is wrong."),
});

/** The findings that make an ad unusable. `headline_present` inverts, so it is handled separately. */
const DEFECTS = ["garbled_text", "cropped_text", "duplicated_text", "foreign_brand", "spec_leak", "invented_figure", "advertiser_unidentifiable", "unwanted_text"];

function buildPrompt({ advertiser, headline, allowedFigures = [], relatedBrands = [], textless = false }) {
  return [
    "You are checking one finished advertising image for DEFECTS before it goes live.",
    "",
    advertiser ? `The advertiser is "${advertiser}". Its own name and logo belong here.` : null,
    // Stated only when true. `unwanted_text` is written to answer FALSE by default, so an
    // ad that legitimately carries copy is never at risk from a line that is absent.
    textless
      ? "This ad was built to carry NO text of its own. Any headline, caption, label, button, "
        + "menu bar or wordmark set as type over the picture is a defect. Words belonging to "
        + "the photographed scene itself are fine."
      : null,
    headline ? `The headline this ad was built to carry is: "${headline}"` : null,
    // Named explicitly rather than left for the model to infer from the headline:
    // the platform is often in the SCENE (a campaign manager on screen) without
    // being in the headline at all.
    relatedBrands.length
      ? `Companies this ad is legitimately about, whose names and marks are expected here: ${relatedBrands.join(", ")}.`
      : null,
    allowedFigures.length
      ? `The advertiser's real figures, which are allowed anywhere in the frame: ${allowedFigures.join(", ")}. Any OTHER currency amount, percentage or multiplier inside a depicted screen or document was invented.`
      : "No figures were supplied for this ad, so any currency amount, percentage or multiplier inside a depicted screen or document was invented.",
    "",
    "Answer each field from what is actually visible. You are looking for mistakes a person "
    + "would call a printing error, not for whether the ad is attractive: composition, colour, "
    + "style and persuasiveness are out of scope and must never influence your answers.",
    "",
    "Be strict about spelling and lenient about taste. A single nonsense word makes an ad "
    + "unusable; an ad you personally find dull is fine.",
  ].filter((l) => l !== null).join("\n");
}

/**
 * Inspect one generated ad.
 *
 * @param {Object} args
 * @param {string} args.imageUrl
 * @param {string} [args.advertiser] — so the advertiser's OWN mark is not reported as foreign
 * @param {string} [args.headline] — the string the ad was built to carry
 * @param {boolean} [args.expectsBrand] — false when the brand is added after this picture is made
 * @param {Object} [args.meter]
 * @returns {Promise<{usable: boolean, defects: string[], notes: string|null, checked: boolean}>}
 *   `checked: false` means the inspection did not run; `usable` is then always true.
 */
export async function inspectAdImage({
  imageUrl, advertiser = null, headline = null, allowedFigures = [], relatedBrands = [],
  textless = false, expectsBrand = true, meter,
} = {}) {
  const pass = (checked = false, extra = {}) => ({ usable: true, defects: [], notes: null, checked, ...extra });
  if (!imageUrl) return pass();

  try {
    const call = generateObjectWithFallback("chat", {
      native: true,
      schema: adImageInspectionSchema,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: buildPrompt({ advertiser, headline, allowedFigures, relatedBrands, textless }) },
          { type: "image", image: imageUrl },
        ],
      }],
      ...(meter ? { meter } : { unmetered: "creative validity gate" }),
    });

    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS));
    const result = await Promise.race([call, timeout]);
    const object = result?.object;
    if (!object) return pass();

    // A picture whose brand is set on it afterwards (creative v2's photo route) cannot fail for
    // not showing one yet: rerolling it only pays for a second picture with the same answer.
    const defects = DEFECTS.filter((k) => object[k] === true && (expectsBrand || k !== "advertiser_unidentifiable"));
    if (object.headline_present === false) defects.push("headline_missing");
    // With no advertiser name supplied there is nothing to look FOR, so the
    // identification finding cannot be trusted and is dropped. Same fail-open
    // contract as everything else here: a check that cannot run lets the ad through.
    const noName = !advertiser || !String(advertiser).trim();

    const kept = noName ? defects.filter((d) => d !== "advertiser_unidentifiable") : defects;

    return {
      usable: kept.length === 0,
      defects: kept,
      notes: (object.notes || "").trim().slice(0, 300) || null,
      checked: true,
    };
  } catch (err) {
    // Fails open, loudly in the log and silently to the user — see the contract above.
    console.warn("[inspectAdImage] inspection failed, passing the ad:", err?.message);
    return pass();
  }
}
