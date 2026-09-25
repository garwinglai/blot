/**
 * The ads, as the owner reads them: assembled in code from the set on record.
 *
 * ⚠️ THE MESSAGE IS BUILT FROM THE RECORD, NOT WRITTEN BY THE MODEL, AND THAT IS THE WHOLE
 * POINT. This is the last thing the owner approves before a campaign is built, so what
 * they read has to be what gets built. Live 2026-09-21, conversation 3ba770a8, with the
 * message left to the model: `checkLengths` rejected a 172-character primary text, Blot
 * shortened it to 112 to get the set recorded, and then wrote the owner's message from its
 * own first draft. They read one ad and approved another. The same turn also showed no
 * image prompt at all, described each picture in a sentence instead, and grouped nothing
 * by angle — every instruction in the brief followed only as far as the model felt like.
 *
 * None of that is possible here. Every word of copy is a field off the version, the
 * grouping is the array order, and the prompt shown is the string generation runs.
 *
 * ⚠️ BLOT'S OWN WORDS ARE RECORD FIELDS TOO — `opening` is written into the tool call and
 * printed verbatim. That is the same shape the strategy document used (`opening`,
 * `tradeoffs`, `findings[].claim`): the model is not silenced, it is made to commit.
 *
 * Pure. Empty string when nothing is recorded, which is what lets the caller fall back to
 * whatever the model said instead of showing an empty turn.
 */
import { currentAngles, creativeDrafts, ANGLES_GO_LABEL } from "../angles/anglesRecord";
import { capacityLine, deriveAdCapacity } from "../angles/adCapacity";
import { adLabel } from "@/lib/ads/creative/adNumbering";
import { pictureWords } from "../angles/pictureWords";
import { clean, fence, join, plural, sentence } from "./docFormat";

/**
 * What is happening to this ad's picture, and the instruction that makes it.
 *
 * ⚠️ AN AD RUNNING THEIR OWN FINISHED IMAGE HAS NO PROMPT, and must not appear to. The
 * file ships as it is: there is no shot to design, so a prompt here would describe a
 * picture that is never made.
 */
function picture(ad, draft, url) {
  if (ad.creative_source === "owner_asset") {
    return { text: "your own image, running exactly as it is", image_url: url || null };
  }
  const from = ad.asset_id ? "built from your image" : ad.creative_source === "owner_reference" ? "built from the ad you shared" : "a new image";
  return {
    text: draft?.image_prompt ? from : `${from}, designed when it renders`,
    image_url: url || null,
    /**
     * ⚠️ EVERY WORD THE PICTURE WILL SET, NOT JUST THE HEADLINE. This was the headline line
     * alone, and the rest of the type — a comparison table's cells, a label, a price —
     * lived only inside the prompt, folded away behind a bar nobody opens. That is where
     * both false claims of 2026-09-22 were approved from. See pictureWords.
     */
    words_in_picture: pictureWords(draft?.image_prompt, draft?.overlay_text),
    // What the picture will be, in words the owner can read. The prompt below is the
    // instruction; this is the description of it, written in the same call.
    summary: clean(draft?.summary) || null,
    // ⚠️ THE EXACT TEXT THAT MAKES THE PICTURE. It is written onto the box as
    // `approved_scene` at build and used verbatim, so what the owner reads here is the
    // instruction they are approving. Never trimmed: a summary is a different picture.
    image_prompt: draft?.image_prompt || null,
  };
}

/** The set as angles with their ads under them, which is how it was written and how it reads. */
function angleSections(ads, drafts, thumbs) {
  const order = [];
  const groups = new Map();
  ads.forEach((ad, i) => {
    const key = String(ad.angle || "").trim().toLowerCase();
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key).push(i);
  });

  return order.map((key) => {
    const indexes = groups.get(key);
    const lead = ads[indexes[0]];
    return {
      name: lead.angle,
      why: lead.buyer_reason,
      /**
       * ⚠️ VERBATIM. NOT clean()'d. THE COPY IS THE AD, NOT BLOT'S VOICE.
       *
       * `clean` strips em dashes and semicolons, which is right for everything Blot says
       * in chat and catastrophic here: it rewrites the ad between the record and the
       * screen. Caught by the scenario harness 2026-09-22 — recorded "an agency charges
       * thousands for — you approve each one", shown "…thousands for. You approve each
       * one." The owner approves one sentence and Meta runs another, which is the exact
       * failure assembling this message from the record was supposed to end.
       *
       * The punctuation rule still holds; it is enforced where it belongs, at the point
       * the copy is WRITTEN (checkAngles), so the record never carries one and there is
       * nothing left for a renderer to fix.
       */
      ads: indexes.map((i) => ({
        label: adLabel(i),
        hook: ads[i].hook,
        primary_text: ads[i].primary_text,
        headline: ads[i].headline,
        description: ads[i].description || null,
        picture: picture(ads[i], drafts[i], ads[i].asset_id ? thumbs.get(ads[i].asset_id) : null),
      })),
    };
  });
}

export function renderAdsDocument({ angles, research = null, sharedImages = [] } = {}) {
  const version = currentAngles(angles);
  if (!version?.ads?.length) return "";
  const thumbs = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]).filter(([id, url]) => id && url));
  const n = version.ads.length;
  // ⚠️ SIZED AGAINST THE SET THAT WAS ACTUALLY WRITTEN, not against the ceiling alone.
  // The count in the title below is rendered from the same array, so a sentence that
  // described only the ceiling could contradict it one line later — and did. Never names
  // the cost per result; that is still the handoff's.
  const capacity = capacityLine(research, n);
  // ⚠️ WHY THE EXTRA AD EARNS ITS SHARE, from Blot, required by checkAngles whenever the
  // set clears the ceiling. Without it the owner reads only that the set is worse than it
  // could be, with no case for it — which is what the last dogfood showed them.
  /**
   * ⚠️ `sentence`, NOT `clean`: it is joined onto the end of the budget line, so it has to
   * READ as the next sentence. Live 2026-09-22 the instruction to "start at because" was
   * taken literally and the owner read "...which is winning. because two ads per angle
   * lets each argument fail on its execution." A lowercase word after a full stop.
   */
  const overReason = sentence(version.over_ceiling_reason);

  /**
   * The first version leads with the business read and what this budget can test. A
   * revision leads with what moved — the owner read the other two one message ago, and
   * repeating them is how a short exchange starts to feel like being sold to twice.
   */
  /**
   * ⚠️ A REVISION IS A SECOND VERSION, NOT A SECOND ATTEMPT. checkAngles sends a set back
   * to be fixed, and Blot calls again — still version 1, but with a change_summary
   * describing what it repaired. Live 2026-09-22 that turned the owner's FIRST view of
   * their ads into "**What changed:** Rewrote every hook and the third angle in my own
   * words instead of echoing the brand kit's pain points, tightened all copy under Meta's
   * character cuts" — Blot's notes to itself, in place of the business read, the budget
   * line and the reason the set runs over. They never saw any of it.
   */
  const revision = version.n > 1 && Boolean(version.change_summary);

  /**
   * ⚠️⚠️ A SET OVER THE CEILING EXPLAINS ITSELF ON EVERY VERSION, NOT JUST THE FIRST.
   *
   * Dropping the budget line on a revision is right when the set fits: they read it one
   * message ago and repeating it is being sold to twice. It is wrong when the set is OVER
   * the ceiling, because then the line is not a recap — it is the only thing on screen
   * explaining why they are looking at more ads than the budget reads.
   *
   * Live 2026-09-25, conversation 100c803b: $50/day reads 2 ads, Blot wrote 4 with a
   * perfectly good reason, the owner revised one picture, and version 2 rendered neither
   * the budget line nor the reason. Owner: "says budget cleanly supports 2, then why does
   * blot offer 4 ads? blot also doesn't explain why it thinks that." It had explained, once,
   * five minutes and one message earlier.
   */
  const overCeiling = n > (deriveAdCapacity(research)?.max_ads ?? n);
  const budgetBlock = [clean(capacity), overReason].filter(Boolean).join(" ") || null;

  return join(
    revision ? `**What changed:** ${clean(version.change_summary)}` : clean(version.opening),
    revision && !overCeiling ? null : budgetBlock,
    fence("ads", { title: `The ${n} ${plural("ad", n)} we'll test`, angles: angleSections(version.ads, creativeDrafts(angles), thumbs) }),
    `[${ANGLES_GO_LABEL}](/action/go)`,
  );
}
