/**
 * Whether a new idea argues a reason to buy the campaign already has, judged by a fast model.
 *
 * ⚠️ A JUDGMENT CODE CANNOT MAKE (live click-through 2026-10-02). Asked for a different bet from a
 * draft's ads, the writer offered "Wool and trees, not petroleum" beside two "Made from nature, not
 * petroleum" ads, and "Wool, not oil" when redoing a whole ad; a sharper brief fixed it offline and
 * not live. The words differ while the reason is the same, so word overlap (repeatsAnAd) cannot see
 * it. One short question to Haiku per set, and a flagged idea goes back to the writer once.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const TIMEOUT_MS = 20000;

const verdictSchema = z.object({
  ideas: z.array(z.object({
    idea: z.number().int().describe("The new idea's number."),
    repeats: z.string().nullable().describe("The campaign ad's argument it repeats, quoted, or null when its reason to buy is new."),
  })),
});

/** The question, in the shape the model reads. Pure. */
export function sameBetPrompt(ideas, alreadyMade) {
  const listed = ideas.map((idea, i) => [`${i + 1}. Argues: ${idea.argument}.`, idea.on_image_words ? `On the image: "${idea.on_image_words}".` : null, idea.picture ? `Picture: ${idea.picture}` : null].filter(Boolean).join(" "));
  return [
    `THE CAMPAIGN'S ADS:\n${alreadyMade.join("\n")}`,
    `NEW IDEAS:\n${listed.join("\n")}`,
    "For each new idea, does it argue the same reason to buy as one of the campaign's ads? The same reason told through a new picture, a new moment or new words is the same. "
    + "A reason none of them argue is new, even when it shares a word with one. Quote the campaign ad's argument it repeats, or null.",
  ].join("\n\n");
}

/** @returns {Promise<{ index: number, fault: string }[]>} the ideas that repeat one, [] when none do or the judge could not answer */
export async function judgeRepeats(ideas = [], alreadyMade = [], { meter = null } = {}) {
  if (!ideas.length || !alreadyMade.length) return [];
  try {
    const call = generateObjectWithFallback("fast", {
      schema: verdictSchema,
      messages: [{ role: "user", content: sameBetPrompt(ideas, alreadyMade) }],
      maxOutputTokens: 1000,
      ...(meter ? { meter } : { unmetered: "same-bet judge" }),
    }, "claude-haiku");
    const result = await Promise.race([call, new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))]);
    // ⚠️ THE AD IT NAMES MUST BE ONE OF THE CAMPAIGN'S (2026-10-06): judging bets with no picture, the
    // judge quoted the new idea back as a campaign ad and flagged all five. A verdict naming no real ad is dropped.
    const plain = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const real = (q) => plain(q).length > 3 && alreadyMade.some((line) => plain(line).includes(plain(q)));
    return (result?.object?.ideas || [])
      .filter((v) => v.repeats && Number.isInteger(v.idea) && ideas[v.idea - 1] && real(v.repeats))
      .map((v) => ({
        index: v.idea - 1,
        fault: `Idea ${v.idea} ("${ideas[v.idea - 1].argument}") argues the same reason to buy as the campaign's "${v.repeats}", in other words. Make it a reason none of the campaign's ads argue.`,
      }));
  } catch (err) {
    console.warn("[judgeRepeats] judge failed, keeping the ideas as written:", err?.message || err);
    return [];
  }
}
