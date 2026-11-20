/**
 * Keep only the intake values the owner really typed.
 *
 * The extraction is a model reading the conversation, and a budget it misheard would
 * be priced and planned as though the owner had said it. So a NUMBER stands only when its
 * digits appear in the owner's own messages — exactly, always, because a misheard budget
 * is money — and a phrase stands only when it is anchored in a word they really typed.
 *
 * ⚠️ TWO STRENGTHS, AND THE SPLIT IS THE DESIGN. A field that DESCRIBES (the goal, a
 * "you pick", the product type) is verified loosely, because a model reading free text
 * normalises it and the worst case is a goal worded a little differently, which the owner
 * reads back on the plan. A field that ACTS ("continue without these") is verified
 * verbatim, because a near miss there waves through a question nobody waved through.
 * Anything unverified is dropped, which should cost one more question — never a wrong
 * plan, and never a question that cannot be answered. Pure.
 */
import { normalizeSaid } from "@/lib/ai/agents/blot/simple/ownerQuote";

const DAYS_PER = { day: 1, week: 7, month: 30.4 };

const ownerMessages = (transcript) => (transcript || []).filter((m) => m?.role === "user").map((m) => (typeof m.content === "string" ? m.content : ""));
const ownerText = (transcript) => ownerMessages(transcript).join("\n");

/** "1500" matches "$1,500", "1.5k" or "1500"; digits only, so "150" never matches "1500". */
export function ownerSaidAmount(text, amount) {
  if (!(amount > 0)) return false;
  const plain = String(text || "").toLowerCase().replace(/(\d),(\d{3})/g, "$1$2");
  const tokens = plain.match(/\d+(?:\.\d+)?k?/g) || [];
  return tokens.some((t) => (t.endsWith("k") ? Number(t.slice(0, -1)) * 1000 : Number(t)) === amount);
}

/** "25%" as written, or "1 in 4" / "one out of four" reduced to 25. */
function ownerSaidRate(text, pct) {
  if (ownerSaidAmount(text, pct)) return true;
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const n = (w) => words[w] || Number(w);
  const pairs = String(text || "").toLowerCase().matchAll(/(\w+)\s+(?:in|out of|of)\s+(\w+)/g);
  return [...pairs].some(([, a, b]) => n(b) > 0 && Math.round((n(a) / n(b)) * 100) === Math.round(pct));
}

/**
 * The rate from a number answering Blot's "out of every 10 ...?", the latest answer first:
 * the whole reply, or the number it opens with ("1, and they stay a year"). "1" to that
 * question is 1 in 10, and read on its own it looks like 1%.
 */
function answeredOutOf(transcript) {
  const msgs = (transcript || []).filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string");
  const rates = [];
  msgs.forEach((m, i) => {
    if (m.role !== "user" || msgs[i - 1]?.role !== "assistant") return;
    const of = Number(msgs[i - 1].content.match(/\bout of (?:every )?(\d+)\b/i)?.[1]);
    const said = Number(m.content.trim().toLowerCase().match(/^(?:about |around |roughly |maybe |probably )?(\d+(?:\.\d+)?)(?:$|[.!,;](?!\d))/)?.[1]);
    if (of > 0 && said >= 0 && said <= of) rates.push(Math.round((said / of) * 1000) / 10);
  });
  return rates.reverse();
}

const YEARS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };

/** "8 months" or a bare "8" as written, or "a year" / "2 years" / "a year and a half" in months. */
function ownerSaidMonths(text, months) {
  if (!(months > 0 && months <= 120)) return false;
  if (ownerSaidAmount(text, months)) return true;
  const spans = String(text || "").toLowerCase().matchAll(/\b(\d+(?:\.\d+)?|an?|one|two|three|four|five)\s+years?( and a half)?\b/g);
  return [...spans].some(([, n, half]) => ((YEARS[n] ?? Number(n)) + (half ? 0.5 : 0)) * 12 === months);
}

const PLACE_WORDS = {
  WEBSITE: /\b(website|site|landing page|web ?page|url)\b|\w\.(com|dev|io|co|app|net|org)\b/i,
  INSTANT_FORM: /\b(instant|lead|facebook|meta|in-app)\s+forms?\b|\bforms?\b/i,
};

/**
 * The owner's own choice of where leads land: the last message naming a place, when it
 * names the one read and not the other.
 *
 * ⚠️ NOBODY IS ASKED THIS ANY MORE — settleLeadDestination derives it from whether the
 * product has a website link. This stays because the owner can still SAY it ("just use a
 * form", "send them to my site"), and a derivation must never overrule what they said.
 * Nothing else reads their words on it, so removing this would silently ignore them.
 */
function ownerChoseDestination(transcript, read) {
  const latestFirst = ownerMessages(transcript).reverse();
  const choice = { website: "WEBSITE", instant_form: "INSTANT_FORM" }[read];
  if (!choice) return null;
  const named = latestFirst.find((msg) => PLACE_WORDS.WEBSITE.test(msg) || PLACE_WORDS.INSTANT_FORM.test(msg));
  const other = choice === "WEBSITE" ? "INSTANT_FORM" : "WEBSITE";
  return named && PLACE_WORDS[choice].test(named) && !PLACE_WORDS[other].test(named) ? choice : null;
}

/**
 * A word the owner typed and a word the model wrote back, judged the same word.
 *
 * Exact, or sharing a four-letter opening at close to the same length: that is how a
 * plural, a tense, a capital or a slipped key differ ("signup"/"signups",
 * "signsup"/"signups", "lead"/"leads"). Below four letters nothing is tolerated, because
 * at that length a near miss is a different word, not a typo.
 */
export function sameWord(a, b) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 2) return false;
  let shared = 0;
  while (shared < Math.min(a.length, b.length) && a[shared] === b[shared]) shared += 1;
  return shared >= 4;
}

/** Words that anchor nothing: a quote made only of these is not evidence of anything. */
export const FILLER = new Set(["the", "a", "an", "and", "or", "for", "to", "of", "my", "our", "your", "more", "some", "just", "want", "get", "with", "from", "them", "that", "this"]);
export const wordsIn = (text) => (String(text || "").match(/[a-z0-9]+/g) || []);

/**
 * Did this quote come from the owner, rather than from the model's imagination?
 *
 * ⚠️ VERBATIM CONTAINMENT WAS THE TEST AND IT WAS THE WRONG ONE FOR FREE TEXT. The
 * extraction is a model reading a conversation, and a model reading free text NORMALISES
 * it — it fixes the typo, settles the plural, picks a casing. Every one of those made the
 * quote stop appearing in the owner's own message, so a real answer was dropped as an
 * invention. Live 2026-09-21: the owner typed "signsup", the read came back "signups",
 * the goal was thrown away, `intakeComplete` stayed false, and the step asked the same
 * question forever while Blot — with no research block to reason from — filled three
 * turns with benchmark figures it made up.
 *
 * So the test is what it was always FOR: is this anchored in something they actually
 * typed? One real word in common is anchored; an invented goal shares none. Filler words
 * carry no anchor, so a quote made only of them still has to match verbatim.
 *
 * ⚠️ THIS IS FOR FIELDS THAT DESCRIBE, NEVER FOR ONE THAT ACTS. See ownerSaidExactly.
 */
function ownerSaidPhrase(said, quote) {
  const q = normalizeSaid(quote);
  if (q.length < 3) return false;
  if (said.includes(q)) return true;
  const anchors = wordsIn(q).filter((w) => w.length >= 3 && !FILLER.has(w));
  if (!anchors.length) return false;
  const typed = wordsIn(said);
  return anchors.some((a) => typed.some((t) => sameWord(t, a)));
}

/**
 * ⚠️ THE STRICT HALF, AND IT STAYS STRICT. A field that DESCRIBES something can be read
 * loosely, because the worst case is a goal worded slightly differently and visible to the
 * owner on the plan. A field that ACTS on their behalf cannot: "continue without these"
 * waves a real question through, and a near miss there skips something nobody skipped.
 */
function ownerSaidExactly(said, quote) {
  const q = normalizeSaid(quote);
  return q.length >= 3 && said.includes(q);
}

export function verifyIntake(extracted, transcript) {
  const text = ownerText(transcript);
  const said = normalizeSaid(text);
  const e = extracted || {};

  const period = DAYS_PER[e.budget_period] ? e.budget_period : null;
  const budgetOk = period && ownerSaidAmount(text, e.budget_amount);
  const dailyCents = budgetOk ? Math.round((e.budget_amount * 100) / DAYS_PER[period]) : null;
  const goal = e.goal && e.goal_quote && ownerSaidPhrase(said, e.goal_quote) ? e.goal : null;
  const saidCents = (amount) => (ownerSaidAmount(text, amount) ? Math.round(amount * 100) : null);

  return {
    daily_budget_cents: dailyCents > 0 ? dailyCents : null,
    budget_period: budgetOk ? period : null,
    budget_deferred: !dailyCents && Boolean(e.budget_deferred_quote) && ownerSaidPhrase(said, e.budget_deferred_quote),
    goal,
    goal_deferred: !goal && Boolean(e.goal_deferred_quote) && ownerSaidPhrase(said, e.goal_deferred_quote),
    objective_named: e.objective_named && e.objective_quote && ownerSaidPhrase(said, e.objective_quote) ? e.objective_named : null,
    // Only from the latest message: a "skip it" said about something else earlier doesn't wave through today's gaps.
    continue_without: Boolean(e.continue_without_quote) && ownerSaidExactly(normalizeSaid(ownerMessages(transcript).at(-1)), e.continue_without_quote),
    close_rate_pct: answeredOutOf(transcript).find((r) => r > 0)
      ?? (e.close_rate_pct > 0 && e.close_rate_pct <= 100 && ownerSaidRate(text, e.close_rate_pct) ? e.close_rate_pct : null),
    lead_value_cents: saidCents(e.lead_value_amount),
    subscriber_months: ownerSaidMonths(text, e.subscriber_months) ? e.subscriber_months : null,
    lifetime_value_cents: saidCents(e.lifetime_value_amount),
    stated_cost_per_result_cents: saidCents(e.cost_per_result_amount),
    margin_pct: e.margin_pct > 0 && e.margin_pct < 100 && ownerSaidAmount(text, e.margin_pct) ? e.margin_pct : null,
    unit_cost_cents: saidCents(e.unit_cost_amount),
    product_type: e.product_type && e.product_type_quote && ownerSaidPhrase(said, e.product_type_quote) ? e.product_type : null,
    lead_destination: ownerChoseDestination(transcript, e.lead_destination),
  };
}

/** Enough to start research: a budget (or "you pick") and a goal (or "you pick"). */
export const intakeComplete = (v) => Boolean((v?.daily_budget_cents || v?.budget_deferred) && (v?.goal || v?.goal_deferred || v?.objective || v?.objective_named));
