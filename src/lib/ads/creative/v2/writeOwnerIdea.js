/**
 * The owner's own idea, written up as a whole v2 ad the moment they pick it.
 *
 * ⚠️ THEIR IDEA, BLOT'S CRAFT (owner call 2026-10-01). Dogfood 2026-10-01: "Ai that runs your meta
 * ads via chat" was saved as a seed with only their words, written up at the build in the old
 * shape (angle, hook, tags), and drawn by the old pipeline as a crumpled note with invented
 * numbers, beside a v2 ad that came out at test quality. Now it gets the same brief, profile,
 * schema and checks as Blot's own ideas: the argument is theirs word for word, and the picture,
 * the words on it and the copy are Blot's to make strong.
 *
 * ⚠️ FAILS OPEN TO THE SEED. A write that errors leaves the idea as it was, so the build still
 * writes it up the old way rather than dropping an ad the owner asked for.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderResearchBlock, RESEARCH_SCOPES } from "@/lib/ads/campaignFlow/prompt/renderResearchBlock";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { adIdeaSchema } from "./ideaSchema";
import { ideaToConcept } from "./ideasToMenu";
import { CONCEPT_CRAFT_V2 } from "./conceptCraft";

const schema = z.object({ ad: adIdeaSchema });

export const ownerIdeaBrief = (idea) => [
  "[THIS STEP: the owner's own idea]",
  "You are the creative director at the best performance ad shop in the world. The owner typed their own idea for an ad, in their words:",
  `"${idea}"`,
  "Write that one ad, finished. It argues what they said, the way they meant it, and claims nothing beyond their idea and what [THE CLIENT] holds. The picture, the words on it and the copy are yours to make as strong as your own best ad.",
  CONCEPT_CRAFT_V2,
].join("\n\n");

/** One seed (from ideaConcepts) as a v2 concept, or the seed itself when the write fails. */
async function writeOne(seed, { research, productTitle, meter }) {
  const prompt = [renderResearchBlock(research, { productTitle, scope: RESEARCH_SCOPES.CREATIVE, creativeV2: true }), ownerIdeaBrief(seed.idea)].join("\n\n");
  const call = (messages) => generateObjectWithFallback("analysis", {
    native: true,
    schema, messages, maxOutputTokens: 6000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "high" } },
    ...(meter ? { meter } : { unmetered: "owner idea write-up" }),
  }, "claude-opus");
  const asConcept = (ad) => ({ ...seed, ...ideaToConcept(ad), idea: seed.idea, angle: seed.idea, needs_writing: false });
  try {
    let { object } = await call([{ role: "user", content: prompt }]);
    // The same checks as the menu, and one rewrite with what they said, as the chat would send back.
    const faults = checkV2Concepts([asConcept(object.ad)], research);
    if (faults.length) {
      ({ object } = await call([
        { role: "user", content: prompt },
        { role: "assistant", content: JSON.stringify(object) },
        { role: "user", content: `That ad was sent back: ${faults.join(" ")}\nSend it again with every one fixed.` },
      ]));
    }
    return asConcept(object.ad);
  } catch (err) {
    console.warn("[writeOwnerIdea] write-up failed, the build writes it the old way:", err?.message || err);
    return seed;
  }
}

/** @returns {Promise<object[]>} the seeds, each written up as a v2 concept where it could be */
export function writeOwnerIdeas(seeds, { research, productTitle = null, meter = null }) {
  return Promise.all((seeds || []).map((seed) => writeOne(seed, { research, productTitle, meter })));
}
