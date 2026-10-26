/**
 * One ad on a draft, redone by the one writer: the parts the owner asked for change, the rest
 * stays word for word, and it stays a different bet from the campaign's other ads.
 *
 * ⚠️ ONE WRITER FOR THE COPY AND THE PICTURE (owner call 2026-10-02). Regenerate used to rewrite
 * copy with an older copy writer that saw only the ads on the same angle, and redraw the picture
 * on the old art director whenever there was a direction, which was nearly always. Now the whole
 * ad is rewritten in one call under the campaign's checks, and the picture is drawn on v2.
 *
 * ⚠️ AN AD FROM BEFORE V2 IS WRITTEN UP WHOLE (owner call 2026-10-02): it has no picture of its own,
 * so it keeps its argument and gets everything else new.
 */
import { judgeRepeats } from "./sameBet";
import { adWriterPrompt, writeAdIdeas } from "./writeAdIdeas";
import { chatIdeasSchema } from "./ideaSchema";
import { ideasToOptions } from "./ideasToMenu";
import { isV2 } from "./flag";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { currentAdLines } from "./reviseBrief";
import { copiesReference } from "./reference/referenceBrief";

/** The longer words of a picture, for comparing two. Pure. */
const pictureWords = (t) => new Set(String(t || "").toLowerCase().match(/[a-z]{4,}/g) || []);

/**
 * ⚠️ A REDRAWN PICTURE THAT IS THE ONE IT HAD (regenerate trial 2026-10-02): told to take a different
 * take, the writer handed back the same phone card with the same three rows, twice. Most of the new
 * picture's words already in the old one is the same picture. Pure.
 */
export function samePicture(before, after) {
  const a = pictureWords(before); const b = pictureWords(after);
  if (a.size < 6 || b.size < 6) return [];
  const shared = [...b].filter((w) => a.has(w)).length;
  return shared / Math.min(a.size, b.size) >= 0.6
    ? ["The picture is the one this ad already has. Make a different picture for the same argument: another moment, scene or kind of picture."]
    : [];
}

// ⚠️ THE PICTURE TOO (2026-10-05). The writer saw only each ad's argument and words, so a new ad
// could argue something new and still look like one the campaign has. A carousel says so.
const PICTURE_CHARS = 110;
const pictureOf = (angle) => {
  const p = String(angle?.design?.picture || "").replace(/\s+/g, " ").trim();
  if (!p) return "";
  const cut = p.length > PICTURE_CHARS ? `${p.slice(0, PICTURE_CHARS).replace(/\s+\S*$/, "")}…` : p;
  return ` | picture: ${angle.cards?.length ? `a carousel of ${angle.cards.length} cards, card 1 ` : ""}${cut}`;
};

/** The ad lines of a draft's other boxes: `- argument: "words" | picture: …`. Pure. */
export function otherAdLines(creatives, adIndex) {
  return (creatives || []).filter((c) => c && c.ad_index !== adIndex && c.angle?.label)
    .map((c) => `- ${c.angle.label}${c.angle.hook ? `: "${c.angle.hook}"` : ""}${pictureOf(c.angle)}`);
}

/**
 * @param {{ research, box, copy: { headline, primary_text, description }, words: string|null, parts: string[], ownerAsked?: string|null, otherAds?: string[], meter?: object }} args
 * @returns {Promise<{ idea: object, faults: string[] }>}
 */
// reference: an ad the owner gave to redo this one from ({ url, mode, read }), migration item 4.
// deadline: when the writing must be done, in a chat turn (turnClock.js).
export async function reviseAd({ research, box, copy = {}, words = null, parts, ownerAsked = null, otherAds = [], meter = null, reference = null, deadline = null }) {
  const old = !isV2(box?.angle);
  const current = currentAdLines({
    argument: box?.angle?.label, words, picture: box?.angle?.design?.picture,
    headline: copy.headline, primaryText: copy.primary_text, description: copy.description,
  });
  const prompt = adWriterPrompt({ kind: "revise", research, ownerAsked, current, parts, otherAds, old, ownerSaid: Boolean(String(ownerAsked || "").trim()), reference });
  const before = box?.angle?.design?.picture || "";
  const check = (o) => [
    ...checkV2Concepts(menuConcepts(ideasToOptions(o.ads)), research, { typed: ownerAsked || "" }),
    ...(parts.includes("picture") ? samePicture(before, o.ads?.[0]?.picture) : []),
    ...copiesReference(o.ads, reference?.read),
  ];
  // The entire ad's new argument must be a new bet; a reworded repeat takes judgment (sameBet.js).
  const judge = parts.includes("angle") && otherAds.length ? (o) => judgeRepeats(o.ads, otherAds, { meter }) : null;
  const { object, faults } = await writeAdIdeas({ prompt, schema: chatIdeasSchema(1), check, judge, research, meter, repairs: 1, deadline });
  return { idea: object.ads[0], faults };
}
