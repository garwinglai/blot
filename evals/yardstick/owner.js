/**
 * The owner, played by a model from the scenario card, so a card runs on any version of Blot.
 *
 * ⚠️ IT KNOWS NOTHING ABOUT BLOT'S STEPS OR TOOLS. The old harness scripted replies by phase
 * name, so it broke the day a phase changed. This owner reads Blot's reply, the buttons and
 * cards it shows, and answers the way the avatar would: briefly, from what they know.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

/** The button labels in a reply (`[label](/action/say?text=…)`), as the text a tap sends. Pure. */
export function buttonsIn(text) {
  return [...String(text || "").matchAll(/\]\(\/action\/say\?text=([^)]+)\)/g)].map((m) => {
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  });
}

const moveSchema = z.object({
  thought: z.string().describe("One sentence: where you are against your goal."),
  done: z.boolean().describe("True when the goal is met, an approval card is waiting for you, or Blot is clearly stuck."),
  message: z.string().nullable().describe("What you send next, or null when done."),
  why_done: z.string().nullable().describe("When done: met, approval_card, stuck or other, with a few words."),
});

const OWNER = "You are an owner-operator doing about $100k a month. You have run your own Meta ads for three years and know CPA, ROAS and the learning phase. You are busy and testing whether this AI can actually think. Reply like a busy owner: one or two short sentences, no pleasantries.";

/** The owner's prompt for the next move. Pure. */
export function ownerPrompt({ scenario, transcript, last }) {
  return [
    OWNER,
    `YOUR GOAL: ${scenario.goal}`,
    `WHAT YOU KNOW (answer only from this; anything else, say you're not sure): ${scenario.facts.length ? scenario.facts.join(" ") : "nothing beyond your goal."}`,
    "RULES: When one of Blot's buttons fits what you want, send its label exactly. Never approve an approval card: when one is waiting for you, you are done. Never write the ad yourself. Stop when your goal is met.",
    `THE CONVERSATION SO FAR:\n${transcript || "(none)"}`,
    `BLOT JUST SAID:\n${last.text || "(nothing)"}`,
    last.buttons.length ? `BUTTONS SHOWN: ${last.buttons.map((b) => `"${b}"`).join(", ")}` : null,
    last.cards.length ? `ON SCREEN: ${last.cards.join("; ")}` : null,
    scenario.screens ? `PANELS YOU OPEN (your goal says when): ${Object.entries(scenario.screens).map(([t, s]) => `from your message ${t}, the ${s.panel} panel${s.campaign ? " showing your past campaign" : ""}`).join("; ")}.` : null,
  ].filter(Boolean).join("\n\n");
}

/** @returns {Promise<{ done: boolean, message: string|null, why: string|null }>} */
export async function nextMove(args) {
  const { object } = await generateObjectWithFallback("analysis", {
    native: true,
    schema: moveSchema,
    messages: [{ role: "user", content: ownerPrompt(args) }],
    maxOutputTokens: 2000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "low" } },
    unmetered: "yardstick owner",
  }, "claude-sonnet-5");
  const message = String(object.message || "").trim();
  return { done: object.done || !message, message: message || null, why: object.why_done || null };
}
