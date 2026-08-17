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
  garbled_text: z.boolean()
    .describe("TRUE if any visible word is misspelled, nonsensical, or made of letter-like shapes that do not form a real word. This includes small background lettering on browser tabs, spreadsheets, signs and packaging. Judge only what you can actually read; ignore text that is deliberately blurred or too small to resolve."),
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
  foreign_brand: z.boolean()
    .describe(`TRUE if a company OTHER than the advertiser is identifiable in the frame by name, wordmark or logo — including inside a depicted screen or on a device bezel. The advertiser is named in the request; its own mark appearing is expected and is NOT a finding.`),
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
  spec_leak: z.boolean()
    .describe("TRUE if any visible text is instruction or specification rather than words meant for a reader. Four kinds: (1) a technical value — a hex colour code such as #795DA5, an RGB triplet, a pixel dimension, a font name used as a label; (2) the name of a UI component standing in for its content — a bar captioned \"progress bar\", a field captioned \"campaign name\"; (3) ART DIRECTION rendered as copy — words describing the design itself, such as \"in staggered highlight blocks\", \"upper-left\", \"on a charcoal field\", \"bold type\", appearing in or appended to the headline or any label; (4) an UNFILLED PLACEHOLDER standing where a real value belongs — a blank underscore rule such as \"from ____\", empty brackets, \"XX\", \"$XX\", \"[price]\", \"Lorem ipsum\". A reader would never see any of these in a real ad. Real copy that happens to contain a number, a price or a percentage is NOT a finding."),
  // ⚠️ IT TALKED ITSELF INTO A MISMATCH. Validating on 2026-08-15 the gate wrote
  // "the required headline is 'Meta campaigns in 60 seconds.' but the ad reads
  // 'Meta campaigns in 60 seconds.' — actually this matches; however..." and
  // returned FALSE anyway, costing a reroll on a good ad. Asking for an exact
  // string match against a PICTURE invites that: line breaks, capitalisation and
  // a full stop are all design decisions, not errors. So the test is the wording,
  // and a match is the default when the words are there.
  headline_present: z.boolean()
    .describe("TRUE if the required headline's WORDING appears in the image and is fully legible. Line breaks, capitalisation, and punctuation are the designer's choice — a headline set across two lines, in capitals, or with a full stop added or dropped still matches. Answer FALSE only when words are genuinely missing, changed, or unreadable. If no headline was required, answer TRUE."),
  // ⚠️ NO max(). A tight ceiling here fails the WHOLE object and loses every
  // boolean with it — which is exactly what happened on the first validation run:
  // the one ad with genuine gibberish came back schema-invalid, the gate failed
  // open by contract, and the defect shipped. The same trap is already documented
  // on direction_summary in artDirectAd. Length is trimmed after validation, where
  // overshooting costs a truncated sentence instead of the entire inspection.
  notes: z.string().optional()
    .describe("One short sentence naming what you saw, quoting the offending text where there is any. Only when something is wrong."),
});

/** The findings that make an ad unusable. `headline_present` inverts, so it is handled separately. */
const DEFECTS = ["garbled_text", "cropped_text", "duplicated_text", "foreign_brand", "spec_leak"];

function buildPrompt({ advertiser, headline }) {
  return [
    "You are checking one finished advertising image for DEFECTS before it goes live.",
    "",
    advertiser ? `The advertiser is "${advertiser}". Its own name and logo belong here.` : null,
    headline ? `The headline this ad was built to carry is: "${headline}"` : null,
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
 * @param {Object} [args.meter]
 * @returns {Promise<{usable: boolean, defects: string[], notes: string|null, checked: boolean}>}
 *   `checked: false` means the inspection did not run; `usable` is then always true.
 */
export async function inspectAdImage({ imageUrl, advertiser = null, headline = null, meter } = {}) {
  const pass = (checked = false, extra = {}) => ({ usable: true, defects: [], notes: null, checked, ...extra });
  if (!imageUrl) return pass();

  try {
    const call = generateObjectWithFallback("chat", {
      schema: adImageInspectionSchema,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: buildPrompt({ advertiser, headline }) },
          { type: "image", image: imageUrl },
        ],
      }],
      ...(meter ? { meter } : { unmetered: "creative validity gate" }),
    });

    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS));
    const result = await Promise.race([call, timeout]);
    const object = result?.object;
    if (!object) return pass();

    const defects = DEFECTS.filter((k) => object[k] === true);
    if (object.headline_present === false) defects.push("headline_missing");

    return {
      usable: defects.length === 0,
      defects,
      notes: (object.notes || "").trim().slice(0, 300) || null,
      checked: true,
    };
  } catch (err) {
    // Fails open, loudly in the log and silently to the user — see the contract above.
    console.warn("[inspectAdImage] inspection failed, passing the ad:", err?.message);
    return pass();
  }
}
