/**
 * The words an owner asked to have on the ad they described, or null when they asked for none.
 *
 * ⚠️ THE IMAGE MODEL NEEDS A PLAIN ANSWER, NOT A RULE (2026-10-10). Their description alone, and it
 * filled an ad-like picture with stock lines ("Optimize performance", "SHOP NOW"). A rule about
 * text ("only what the owner's words ask for"), and it printed their whole request on the image.
 * So their words are read once here, and the image model is told exactly which text, or none.
 * theirWords holds the answer to words they wrote, typos fixed.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { normalizeSaid } from "@/lib/ai/agents/blot/simple/ownerQuote";

/** Edits between two short words, so a fixed typo still counts as their word. Pure. */
function edits(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/**
 * Their words, typos fixed: every word on the image is one of theirs or a fixed spelling of one
 * ("runs" for "run", "Meta" for "meta"), and most are theirs exactly. Anything else is Blot's
 * line, not theirs, and is dropped. Pure.
 * ⚠️ TYPOS FIXED, WORDS KEPT (dogfood 2026-10-02): "AI that your run your meta ads" was set on the
 * image as typed, because this held them to the letter.
 */
export function theirWords(words, description) {
  const said = normalizeSaid(description).split(" ").filter(Boolean);
  const mine = normalizeSaid(words || "").split(" ").filter(Boolean);
  if (!mine.length) return null;
  const close = (w) => said.some((s) => s === w || (Math.min(s.length, w.length) >= 3 && edits(s, w) <= (w.length > 5 ? 2 : 1)));
  const exact = mine.filter((w) => said.includes(w)).length;
  return mine.every(close) && exact * 2 >= mine.length ? String(words).trim() : null;
}

const schema = z.object({
  words: z.string().nullable().describe("The exact words they want shown on the image, with only typos fixed. Null when they asked for none."),
});

/** @returns {Promise<string|null|undefined>} undefined when the read failed, so nothing is said either way */
export async function wordsTheyAsked(description, { meter = null } = {}) {
  try {
    const { object } = await generateObjectWithFallback("fast", {
      schema,
      // ⚠️ A NAMED PRODUCT IS NOT TEXT (dogfood 2026-10-11): "grabbing an UNREAL chocolate peanut
      // butter cup" was read as words to show, and the image model drew them on a cardboard sign.
      system: "An ad owner described the ad they want. Report only the words they asked to have written on the image: a line they say it says or reads, a headline they wrote out, or words they put in quotes. Naming the product or describing the scene (\"a kid grabs an UNREAL\") is not asking for text, so then the answer is null.",
      prompt: String(description || ""),
      temperature: 0,
      ...(meter ? { meter } : { unmetered: "described ad words" }),
    }, "claude-haiku");
    return object.words ? theirWords(object.words, description) : null;
  } catch (err) {
    console.warn("[wordsTheyAsked] read failed, their words go as written:", err?.message || err);
    return undefined;
  }
}
