/**
 * "Improve with AI" for the Business tab's Description and Audience: rewrite the owner's text
 * into what Blot's strategy and ad steps actually need from it.
 *
 * The goals come from how the text is read, not from taste:
 *  - Description is the line under [THE CLIENT] in every ad brief (renderClientBlock) and the
 *    thing the strategy positions against (gaps.js). It has to say what is sold, to whom, and how
 *    a sale happens, because that decides purchase vs lead campaigns and the whole angle set.
 *  - Audience is read as "THE BUYER, in the owner's words ... write to them". Angles and copy aim
 *    at it, so a situation and a motive beat an age band.
 *  - ⚠️ NOTHING INVENTED. The rewrite may only use the owner's text and the facts already in their
 *    Business Context. Every figure must come from one of those (addsNoFigures, checked here).
 *  - No em dashes or semicolons, since the ad step refuses them.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { addsNoFigures } from "./improveFact";

const FIELDS = {
  business_description: {
    label: "business description",
    max: 500,
    goal: `Two or three plain sentences a new strategist could act on:
- What is sold, named specifically (the product or service, not the category's buzzwords).
- Who buys it and where they get it (online and shipped, in person, a service area, a call).
- How a sale happens: buy online, book, request a quote, sign up. Say a price or plan only if given.
- What makes it different, if the owner or the facts say so.`,
  },
  target_audience: {
    label: "target audience",
    max: 450,
    goal: `Two or three plain sentences describing the people who buy, so ads can be written to them:
- Who they are, in the terms that matter for this purchase (role, stage of life, kind of business, place).
- The moment or problem that makes them look for this, and what they want to get or avoid.
- What they use or do today instead, if known.
Keep any age, location or job the owner named. Never add one they did not.`,
  },
};

export const PROFILE_FIELDS = Object.keys(FIELDS);

const schema = z.object({
  text: z.string().describe("The improved text"),
  note: z.string().describe("One short sentence telling the owner what detail would make it stronger, or empty"),
});

export async function improveProfileField({ field, text, business, facts = [], meter }) {
  const f = FIELDS[field];
  const about = [business?.business_name, business?.industry].filter(Boolean).join(", ");
  const known = facts.map((x) => x.text).filter(Boolean).slice(0, 30);
  const context = [
    field === "target_audience" && business?.business_description ? `What the business does: ${business.business_description}` : null,
    known.length ? `Already known to be true (from their own Business Context, safe to use):\n${known.map((t) => `- ${t}`).join("\n")}` : null,
  ].filter(Boolean).join("\n\n");

  const { object } = await generateObjectWithFallback("chat", {
    schema,
    maxOutputTokens: 600,
    meter,
    prompt: `You tidy the ${f.label} a business owner wrote${about ? ` for ${about}` : ""}. Blot, their AI media buyer, reads it before planning every campaign and writing every ad, so it must be specific, true and plain.

What a good one says:
${f.goal}

Rules:
- Use only what the owner wrote and the known facts below. If you are unsure something is true, leave it out.
- Keep every number, price, rating and time period exactly. Never add a figure, award, guarantee or customer count.
- Plain words, written about the business, not to the reader. No slogans, no "you", no exclamation marks, no hype ("premium", "seamless", "transform", "elevate", "best in class").
- Under ${f.max} characters. No em dashes and no semicolons.

If it cannot get better without something only the owner knows, do only the safe cleanup and put one short hint in "note", like "Add how customers buy, online or by booking a call." Plain words, no dashes. Otherwise leave "note" empty.
${context ? `\n${context}\n` : ""}
What they wrote:
${text}`,
  }, "claude-sonnet");

  const raw = String(object?.text || "").trim();
  const note = String(object?.note || "").replace(/\s*[–—]\s*/g, " to ").trim() || null;
  if (!raw) return null;
  const next = raw.replace(/\s*[—;]\s*/g, ", ").slice(0, f.max + 100);
  const source = [text, ...known].join("\n");
  return addsNoFigures(source, next) ? { text: next, note } : { text, note: NO_NEW_FIGURES };
}

const NO_NEW_FIGURES = "Blot kept your wording so no number changes. Add any figures yourself.";
