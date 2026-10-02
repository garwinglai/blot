/**
 * "Improve with AI" for one Off-limits rule ({ topic, reason } on branding.restricted_topics).
 *
 * Blot reads these as "Off-limits: rule (why)" in every strategy and ad brief (brandSection,
 * renderClientBlock). A rule only works if a writer can tell whether an ad breaks it, so the
 * rewrite names the exact thing that must not appear: a claim, a subject, a comparison, an image,
 * an offer. "Nothing about weight" becomes "Weight loss claims or before and after body photos".
 *
 *  - ⚠️ SAME MEANING, NEVER NARROWER. Tightening a rule must not let through what the owner meant
 *    to rule out. When unsure, the rewrite stays broad.
 *  - The reason is the owner's knowledge (a legal letter, a past rejection, a family rule). It is
 *    tidied, never invented. An empty reason stays empty, with a note asking for it.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { addsNoFigures } from "./improveFact";

const schema = z.object({
  topic: z.string().describe("The rule: what ads must never say or show"),
  reason: z.string().describe("The owner's reason, tidied, or empty if they gave none"),
  note: z.string().describe("One short sentence telling the owner what would make the rule clearer, or empty"),
});

export async function improveOffLimits({ topic, reason, business, meter }) {
  const about = [business?.business_name, business?.industry].filter(Boolean).join(", ");
  const { object } = await generateObjectWithFallback("chat", {
    schema,
    maxOutputTokens: 400,
    meter,
    prompt: `A business owner${about ? ` (${about})` : ""} told their AI media buyer what their ads must never do. Blot reads this rule before writing every strategy, angle, image and line of copy, so it has to be clear enough to check an ad against.

Rewrite "topic" as one short rule, under 90 characters, that names exactly what must not appear: a claim, a subject, a comparison, a kind of image, an offer or a word pattern.
- Keep the owner's meaning. Never make the rule narrower than they meant. If it is unclear how wide they meant it, keep it wide.
- Name the thing, not a feeling. "Pricing or discounts" beats "cheap stuff".
- Write it as the thing to avoid, not as an instruction. No "don't", no "never", no "you".
- Keep any number exactly. Never add one.

Tidy "reason" into one plain sentence if they gave one. Never invent a reason. If they gave none, return it empty.

If the rule cannot get clearer without something only the owner knows, put one short hint in "note", like "Say whether this covers images too." Plain words, no dashes. Otherwise leave "note" empty.
No em dashes and no semicolons anywhere.

Their rule: ${topic}
Their reason: ${reason || "(none given)"}`,
  }, "claude-sonnet");

  const clean = (s, max) => String(s || "").replace(/\s*[—;]\s*/g, ", ").trim().slice(0, max);
  const next = { topic: clean(object?.topic, 120), reason: reason ? clean(object?.reason, 200) || reason : "" };
  const note = String(object?.note || "").replace(/\s*[–—]\s*/g, " to ").trim() || null;
  if (!next.topic) return null;
  const source = `${topic}\n${reason || ""}`;
  return addsNoFigures(source, `${next.topic}\n${next.reason}`) ? { ...next, note } : { topic, reason: reason || "", note: NO_NEW_FIGURES };
}

const NO_NEW_FIGURES = "Blot kept your wording so no number changes.";
