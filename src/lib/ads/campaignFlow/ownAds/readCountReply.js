/**
 * The owner's answer to the count question, when they typed it rather than tapped a tab.
 *
 * ⚠️ A MODEL READS IT, NOT A PHRASE LIST (owner call 2026-09-29, feedback_llm_reads_replies_not_
 * phrase_lists). "use this one then generate the rest" and "those two are fine, just go" say
 * what a regex cannot guess. Only an ad they name by its #name is matched in code first: the
 * count question shows each name, and it is the answer it invites.
 *
 * Returns { decision: "fill" | "keep" } or { decision: "dropped", dropped: [keys] }, or null
 * when the reply decides nothing, which leaves the question open.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const stem = (name) => String(name || "").toLowerCase().replace(/^#/, "").replace(/\.[a-z0-9]{2,5}$/, "").trim();

/** The ads named in their words, by name with or without # or the file's extension. Pure. */
export function dropsByName(text, ads) {
  const said = String(text || "").toLowerCase();
  const hits = (ads || []).filter((a) => {
    const name = stem(a.name);
    return name.length >= 2 && (said.includes(`#${name}`) || said.includes(name));
  });
  return hits.length && hits.length < ads.length ? hits.map((a) => a.key) : null;
}

const countSchema = z.object({
  decision: z.enum(["fill", "keep", "drop", "none"]).describe(
    "fill: Blot should make the missing ads. keep: run only the ads they have. drop: leave out one or more of their ads. none: the reply does not answer the question (a question, or something else).",
  ),
  names: z.array(z.string()).describe("For drop: the name of each ad to leave out, copied exactly from the list. Empty otherwise."),
});

/** Keeps only what the question allowed: fill or keep when short, keep or drop when over. Pure. */
export function verifyCountReply(object, { gap, ads = [] }) {
  const d = object?.decision;
  if (d === "keep") return { decision: "keep" };
  if (d === "fill" && gap === "under") return { decision: "fill" };
  if (d === "drop" && gap === "over") {
    const wanted = new Set((object.names || []).map(stem));
    const keys = ads.filter((a) => wanted.has(stem(a.name || a.key))).map((a) => a.key);
    return keys.length && keys.length < ads.length ? { decision: "dropped", dropped: keys } : null;
  }
  return null;
}

export async function readCountReply({ text, gap, ads = [], target, meter, generate = generateObjectWithFallback }) {
  const said = String(text || "").trim();
  if (!said || !gap) return null;
  if (gap === "over") {
    const byName = dropsByName(said, ads);
    if (byName) return { decision: "dropped", dropped: byName };
  }
  const list = ads.map((a) => `- ${a.name || a.key}${a.shows ? `: ${a.shows}` : ""}`).join("\n");
  const asked = gap === "under"
    ? `Their budget tests ${target} ads and they have ${ads.length}. Blot asked whether to make the rest, or run only theirs.`
    : `Their budget tests ${target} ads and they shared ${ads.length}. Blot asked which to leave out, or whether to run them all anyway.`;
  try {
    const { object } = await generate("fast", {
      schema: countSchema,
      prompt: `An advertiser is setting up a Meta campaign with Blot.\n${asked}\n\nTheir ads:\n${list}\n\nTheir reply:\n"${said.slice(0, 600)}"\n\nWhat did they decide?`,
      temperature: 0,
      meter,
    }, "claude-haiku");
    return verifyCountReply(object, { gap, ads });
  } catch (err) {
    console.error("[readCountReply] failed:", err?.message || err);
    return null;
  }
}
