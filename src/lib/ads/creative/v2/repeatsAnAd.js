/**
 * An idea that says what one of the campaign's ads already says, caught in code so the writer
 * rewrites it (migration item 3 trial, 2026-10-02): handed the draft's ads and told to make a new
 * bet, the writer still offered "You ask. It builds. You approve." beside an ad reading "You ask.
 * It builds the campaign." The owner picked it, and the campaign would have paid to test one bet twice.
 */
const FILLER = new Set(["the", "and", "you", "your", "its", "it's", "for", "with", "that", "this", "are", "was", "not", "but", "all", "our", "get", "from", "out", "just", "what", "who", "more", "than", "then", "into", "one"]);

/** The words that carry the meaning, crudely stemmed. Pure. */
export function meaningWords(text) {
  return new Set(String(text || "").toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !FILLER.has(w)).map((w) => w.replace(/(?<=..)(es|s)$/, "")));
}

/** Whether two lines say mostly the same thing: most of the shorter one's words are in the other. Pure. */
export function saysTheSame(a, b) {
  const x = meaningWords(a); const y = meaningWords(b);
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  if (small.size < 2) return false;
  const shared = [...small].filter((w) => big.has(w)).length;
  return shared / small.size >= 0.6;
}

/** Splits an already-made line (`- argument: "words"`) into its argument and its words. Pure. */
export function madeParts(line) {
  const m = String(line || "").replace(/^-\s*/, "").match(/^(.*?)(?::\s*"(.*?)")?(?:\s*\|\s*picture:.*)?$/);
  return { argument: (m?.[1] || "").trim(), words: (m?.[2] || "").trim() };
}

/** @returns {string[]} one fault per idea that repeats an ad already made */
export function repeatsAnAd(ideas = [], alreadyMade = []) {
  const made = alreadyMade.map(madeParts);
  return ideas.flatMap((idea, i) => {
    const twin = made.find((m) => (m.words && idea?.on_image_words && saysTheSame(idea.on_image_words, m.words)) || (m.argument && saysTheSame(idea?.argument, m.argument)));
    return twin ? [`Idea ${i + 1} ("${idea.on_image_words || idea.argument}") says what an ad this campaign already has says ("${twin.words || twin.argument}"). Make it a different bet: another reason to buy, not new words for the same one.`] : [];
  });
}
