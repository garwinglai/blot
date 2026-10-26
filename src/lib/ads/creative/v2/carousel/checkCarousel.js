/**
 * The checks a written carousel gets: every card the checks one ad gets, and the set held together.
 *
 * ⚠️ THE CARDS FAIL TOGETHER, NOT ONE BY ONE. The old carousel shipped "$59/month. Agency-level AI."
 * beside "Agency-level Meta AI for $59/mo": each card was fine alone, and the swipe said one thing
 * three times. So two cards whose words or pictures say the same thing are sent back, in code.
 */
import { MAX_IMAGE_WORDS } from "../designSchema";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { ideasToOptions } from "../ideasToMenu";
import { saysTheSame } from "../repeatsAnAd";
import { samePicture } from "../reviseAd";
import { cardsAsAds, CARD_HEADLINE_MAX, CARD_DESCRIPTION_MAX } from "./carouselIdea";

const lines = (card) => [card.on_image_words, card.headline].filter((t) => String(t || "").trim());

/** Two cards of one carousel that say or show the same thing. Pure. */
export function cardsRepeat(cards = []) {
  const out = [];
  for (let a = 0; a < cards.length; a += 1) {
    for (let b = a + 1; b < cards.length; b += 1) {
      const said = lines(cards[a]).find((x) => lines(cards[b]).some((y) => saysTheSame(x, y)));
      if (said) out.push(`cards ${a + 1} and ${b + 1} say the same thing ("${said}"); give card ${b + 1} a new reason to keep swiping`);
      else if (samePicture(cards[a].picture, cards[b].picture).length) out.push(`cards ${a + 1} and ${b + 1} show the same picture; give card ${b + 1} its own`);
    }
  }
  return out;
}

// ⚠️ A FEW CHARACTERS OF SLACK OVER WHAT THE WRITER IS TOLD (carousel round 1, 2026-10-03). A model
// cannot count exactly, and a 33-character headline went to the owner as a line to check after its
// rewrite. Meta's lengths are recommendations: a line a little over them is shown whole.
const SLACK = 4;

/** Lines too long for a card, where Meta cuts them. Pure. */
const words = (t) => String(t || "").trim().split(/\s+/).filter(Boolean).length;

export function cardsTooLong(cards = []) {
  return cards.flatMap((c, i) => [
    // A card is one step of a swipe, so its words stay few (the single ad's cap went 2026-10-11).
    ...(words(c.on_image_words) > MAX_IMAGE_WORDS ? [`card ${i + 1} puts ${words(c.on_image_words)} words on the picture; keep it to ${MAX_IMAGE_WORDS} and let the card's headline carry the rest`] : []),
    ...(String(c.headline || "").length > CARD_HEADLINE_MAX + SLACK ? [`card ${i + 1}'s headline is ${c.headline.length} characters; keep it to ${CARD_HEADLINE_MAX}`] : []),
    ...(String(c.description || "").length > CARD_DESCRIPTION_MAX + SLACK ? [`card ${i + 1}'s description is ${c.description.length} characters; keep it to ${CARD_DESCRIPTION_MAX} or leave it empty`] : []),
  ]);
}

/**
 * @param {object[]} ideas carousels as written (with cards)
 * @returns {string[]} faults, each naming the carousel it is in
 */
/**
 * One fault said once for the set (carousel round 3, 2026-10-05): the same "four" flagged on card 2,
 * card 3 and card 4 read as three faults and was sent back as three. Faults that differ only in the
 * card they name are joined. Pure.
 */
export function onceForTheSet(faults) {
  const groups = new Map();
  for (const f of faults) {
    const m = String(f).match(/^(\d+)('s)? (.*)$/s);
    const key = m ? `${m[2] || ""} ${m[3]}` : f;
    if (!groups.has(key)) groups.set(key, { cards: [], text: f, m });
    if (m) groups.get(key).cards.push(m[1]);
  }
  return [...groups.values()].map(({ cards, text, m }) => (cards.length > 1 ? `${cards.join(", ")}${m[2] || ""} ${m[3]}` : text));
}

export function checkCarousels(ideas = [], research, { offer = null, typed = "" } = {}) {
  return ideas.flatMap((idea, i) => {
    const cards = idea?.cards || [];
    const perCard = onceForTheSet(checkV2Concepts(menuConcepts(ideasToOptions(cardsAsAds(idea))), research, { offer, typed }));
    const faults = [...perCard.map((f) => `cards, numbered from 1: ${f}`), ...cardsTooLong(cards), ...cardsRepeat(cards)];
    return faults.map((f) => `Carousel ${i + 1}, ${f}`);
  });
}
