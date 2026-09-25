/**
 * The way out a step has to offer, and the guarantee that it is actually there.
 *
 * ⚠️⚠️ ASKED FOR IT AND SOMETIMES DID NOT GET IT. Three steps end by telling the model to
 * print a tab — the offer step's "No offer running", the gaps step's "Continue without
 * these", the assets step's "Generate for me, I have no images to share". All three are
 * prose instructions, and prose instructions get dropped. The scenario harness has graded
 * "reply without the tab it needed" on the offer step in every run of 2026-09-25.
 *
 * What it costs when it goes missing is not cosmetic. The tab IS the answer for the common
 * case: most campaigns run no offer, most owners have no images, and plenty of owners have
 * no conversion rate to hand. Without it they have to work out that a reply is wanted and
 * what it should say — and the words they then type are read by a model instead of matched
 * as a button, which is the loop `saidNoCreatives` and `saidNoOffer` exist to avoid. It is
 * also how "Continue without an offer" got typed at a step whose tab had not rendered, and
 * waved through two research questions that had never been asked (see ownerWentAhead).
 *
 * ⚠️ SAME SHAPE AS THE TRADEOFFS, FOR THE SAME REASON. renderTradeoffs is appended rather
 * than requested because the model shipped two of four when it was merely asked. Everything
 * upstream was right; the unreliable part was the asking. This is that fix, for the tabs.
 *
 * ⚠️ ONE DEFINITION, USED TO ASK AND TO ENFORCE. The brief prints the tab from here and the
 * turn checks for it from here, so the sentence the model is given and the string the check
 * looks for can never drift apart. A guard reading a different constant than the brief
 * prints would append a SECOND tab beside a perfectly good one.
 *
 * Pure. Knows nothing about the turn beyond its step and whether pictures were shared.
 */
import { PHASES } from "../phase";
import { NO_OFFER_TEXT } from "../offer/offerRecord";
import { NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT } from "../creatives/creativesRecord";
import { CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";

/** A say-tab. The label and the text are the same string on every one of these steps. */
export const sayTab = (text) => `[${text}](/action/say?text=${encodeURIComponent(text)})`;

/**
 * The one answer this step hands the owner as a button, or null for a step that has none.
 *
 * ⚠️ THE ASSETS STEP HAS TWO, AND WHICH ONE DEPENDS ON WHAT THEY SHARED. With pictures on
 * the table the way out is "generate all of them for me instead"; with none it is "I have
 * no images to share". Offering the wrong one puts a sentence in their transcript they did
 * not mean — see the renderCampaignTail test that holds these apart.
 */
export function stepWayOut(phase, { sharedImages = [] } = {}) {
  if (phase === PHASES.OFFER) return NO_OFFER_TEXT;
  if (phase === PHASES.GAPS) return CONTINUE_WITHOUT_TEXT;
  if (phase === PHASES.ASSETS) {
    return (sharedImages || []).some((i) => i?.asset_id) ? SKIP_CREATIVES_TEXT : NO_CREATIVES_TEXT;
  }
  return null;
}

/**
 * Was this exact way out already offered in the message?
 *
 * ⚠️ MATCHED ON THE DECODED TEXT, NOT ON THE RAW LINK. A model writing the same tab with
 * "+" for spaces, or with the label cased differently, has still offered it — appending a
 * second one there would show the owner the same button twice. Same read the harness's own
 * tap() does, so a tab this accepts is a tab a tap can find.
 */
export function offersWayOut(content, text) {
  const want = String(text || "").trim().toLowerCase();
  if (!want) return true;
  return [...String(content || "").matchAll(/\]\(\/action\/say\?text=([^)]+)\)/g)].some((m) => {
    try {
      return decodeURIComponent(m[1].replace(/\+/g, "%20")).trim().toLowerCase() === want;
    } catch {
      return false;
    }
  });
}

/**
 * The message with its step's way out on the end, added only when it is missing.
 *
 * ⚠️ AN EMPTY MESSAGE IS LEFT ALONE. A turn that produced no text failed for some other
 * reason, and a lone button under nothing would be the only thing the owner sees.
 */
export function withStepWayOut(content, phase, ctx = {}) {
  const body = typeof content === "string" ? content : "";
  if (!body.trim()) return content;
  const text = stepWayOut(phase, ctx);
  if (!text || offersWayOut(body, text)) return content;
  return `${body.trimEnd()}\n\n${sayTab(text)}`;
}
