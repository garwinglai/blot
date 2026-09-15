/**
 * Voice primitives — composable code helpers that produce chat text matching
 * BLOT_FORMAT. Both deterministic preamble builders and (eventually) LLM
 * prompt examples consume these, so voice can't drift between the two
 * pipes.
 *
 * Each primitive owns ONE shape decision (when to bold, when to bullet,
 * how dollars render, which characters are forbidden). Callers compose
 * primitives to assemble a chat turn — they never inline markdown or do
 * their own formatting. If a caller is reaching for `**...**` or `- ` by
 * hand, that's the signal a new primitive is missing.
 *
 * Voice rules enforced here, not in builder code:
 *   - banned characters (em dash, en dash, semicolon, tilde, curly quotes,
 *     ellipsis) — see BANNED_CHARS below
 *   - whole-dollar rounding ("$545" not "$545.32")
 *   - bullets only for 3+ parallel items; 2 items render inline as prose
 *   - opening is always a conversational sentence, never a heading
 *
 * NOT in scope: WHY decisions (which numbers to surface, which alternatives
 * to recommend, what verdict applies). Those stay in the calling builder.
 * Primitives only own SHAPE.
 */

// Em dash, en dash, semicolon, tilde, ellipsis, curly quotes. The strategist
// prompt's hard-banned punctuation. Replacements aim for the closest plain
// equivalent that doesn't change cadence.
const BANNED_REPLACEMENTS = {
  "—": ". ", // em dash → sentence break
  "–": "-",  // en dash → hyphen
  ";": ". ",      // semicolon → sentence break
  "~": "",        // tilde approximation → drop (caller should write "around X")
  "…": "...", // ellipsis → three dots
  "“": '"', // curly double left
  "”": '"', // curly double right
  "‘": "'", // curly single left
  "’": "'", // curly single right
};
const BANNED_CHARS = new RegExp(
  `[${Object.keys(BANNED_REPLACEMENTS).map((c) => c === "\\" ? "\\\\" : c).join("")}]`,
  "g",
);

/**
 * Strip banned punctuation from any chat-text string. The basement primitive
 * other helpers stack on. Use directly when you have a hand-rolled chat
 * string that doesn't fit a more specific primitive (receipt, metricLead,
 * optionList) but still needs the same banned-char enforcement.
 *
 * Em dash → ". ", semicolon → ". ", en dash → "-", tilde → "", ellipsis
 * → "...", curly quotes → straight. Horizontal whitespace runs collapsed
 * to single spaces (newlines preserved so compose() paragraph breaks
 * survive).
 */
export function stripBanned(str) {
  if (str == null) return str;
  return String(str)
    .replace(BANNED_CHARS, (m) => BANNED_REPLACEMENTS[m] ?? "")
    .replace(/[ \t]{2,}/g, " ");
}

/**
 * Prose-safe banned-char stripper for FREE-FORM text — LLM chat replies, ad
 * copy, plan-alert details, anything not built from primitives. Same banned
 * set + replacements as stripBanned (single source of truth), but adds the
 * handling raw model prose needs that clean primitive inputs never do:
 *
 *   - em dash / semicolon → sentence break, CONSUMING the surrounding spaces
 *     (so "does both — no more" becomes "does both. No more", not the
 *     "does both . no more" that stripBanned's bare char-swap would leave).
 *   - capitalizes the first letter after an inserted break so it reads like
 *     real prose.
 *   - skips the break entirely when a sentence already ended right before
 *     (no ".." artifacts, ellipsis "..." stays intact).
 *   - PROTECTS fenced code, inline code, and URLs — a ";" in JSON or a "~" in
 *     a citation URL is literal syntax, not AI punctuation, so it's left alone.
 *
 * This is the function every LLM-output chokepoint should call. stripBanned
 * stays the minimal primitive for the deterministic builders (clean inputs).
 */
export function stripBannedFromText(text) {
  if (text == null) return text;
  const segments = [];
  const stash = (m) => `\u0000${segments.push(m) - 1}\u0000`;
  let out = String(text)
    .replace(/```[\s\S]*?```/g, stash) // fenced code blocks
    .replace(/`[^`\n]*`/g, stash) // inline code
    .replace(/\bhttps?:\/\/[^\s)\]]+/g, stash); // bare or markdown-link URLs

  // A sentence break is wrong for three shapes of em dash, where it strands a fragment
  // ("what do you want more of. Signups, or something else?"): a pair around an aside
  // reads as parentheses, one inside parentheses as a comma, and one leading into the
  // rest of a question as a colon. A pair only brackets a short aside with its quotes
  // closed, so a dash after a label never pairs with one inside a quoted phrase far on.
  const aside = (m, words) => (words.length <= 80 && (words.match(/"/g) || []).length % 2 === 0 ? ` (${words}) ` : m);
  out = out
    .replace(/\(([^()\n—]*?)[ \t]*—[ \t]*([^()\n—]*?)\)/g, "($1, $2)")
    .replace(/[ \t]*—[ \t]*([^—\n.!?]+?)[ \t]*—[ \t]*/g, aside)
    .replace(/[ \t]*—[ \t]*(?=[^—\n.!?]*\?(?![\w=]))/g, ": ");

  // em dash + semicolon → sentence break, space-consuming + capitalization.
  out = out.replace(/[ \t]*[—;][ \t]*([a-z])?/g, (_m, nextChar, offset, full) => {
    const lead = /[.!?]/.test(full[offset - 1] || "") ? " " : ". ";
    return nextChar ? lead + nextChar.toUpperCase() : lead;
  });

  // Remaining banned chars (en dash, ellipsis, curly quotes, tilde) + space
  // collapse go through the canonical primitive — em/semicolon are already gone.
  out = stripBanned(out).trim();

  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => segments[Number(i)]);
}

/**
 * Whole-dollar formatter. Always strips cents, always includes the dollar
 * sign, always uses locale thousands separators ("$1,200" not "$1200").
 * Returns "$?" when the value is missing or non-finite so a bug never
 * silently emits a blank metric.
 *
 * Use directly when the dollar amount appears inline in prose and does NOT
 * need bold emphasis. Use keyMetric() when the amount IS the verdict / call
 * the user must register.
 */
export function dollars(cents) {
  if (cents == null || !Number.isFinite(cents)) return "$?";
  return `$${Math.round(cents / 100).toLocaleString("en-US")}`;
}

/**
 * Bold a key metric the user must register. Use sparingly — bolding every
 * number is decoration, not emphasis. Reserve for the call (recommended
 * daily) or the load-bearing verdict (projected vs break-even).
 *
 * Example: keyMetric(30000, "/day") → "**$300/day**"
 */
export function keyMetric(cents, unit = "") {
  return `**${dollars(cents)}${stripBanned(unit)}**`;
}

/**
 * Bold a non-dollar term — a verdict ("inadequate"), a campaign event
 * ("PURCHASE"), a key term the user needs to register. Use for the same
 * eye-pull purpose as keyMetric but when the value isn't a dollar amount.
 *
 * Returns empty string for empty input so caller can safely splice it into
 * a sentence without producing "** **" artifacts.
 */
export function bold(text) {
  if (!text) return "";
  return `**${stripBanned(text)}**`;
}

/**
 * "Product locked in." style receipt. Always one sentence, terminating
 * period, no markdown. Used as the opener for synthetic-trigger preambles
 * that acknowledge a user submit before moving on. Caller passes the bare
 * phrase; the primitive owns the period (and strips any banned chars).
 */
export function receipt(label) {
  if (!label) return "Got it.";
  const trimmed = stripBanned(String(label)).trim().replace(/[.!?]+$/, "");
  return `${trimmed}.`;
}

/**
 * Bold-led metric verdict — the "projected $X vs break-even $Y, losing $Z"
 * pattern. Always opens with a bolded short verdict phrase ("Heads up"),
 * then states the comparison fact, then the loss/consequence, then optional
 * parenthetical context.
 *
 * Bold policy: the verdict phrase + every dollar amount inside the
 * comparison gets bolded, because the comparison IS the verdict here. Other
 * primitives (plain prose) do not bold by default.
 *
 * Inputs:
 *   verdictPhrase  default "Heads up". Short, no punctuation.
 *   primary        { label: "cost to acquire a customer", cents: 4200 }
 *   compare        { label: "break-even cost per customer", cents: 3800 }
 *   loss           optional { cents: 400, perUnit: "per sale" }
 *   context        optional { aov_cents, margin_pct } — rendered parenthetically
 */
export function metricLead({
  verdictPhrase = "Heads up",
  primary,
  compare,
  loss,
  context,
}) {
  if (!primary || !compare) {
    throw new Error("metricLead requires primary + compare");
  }
  const head = `**${stripBanned(verdictPhrase)}.**`;
  const fact = `Projected ${keyMetric(primary.cents)} ${stripBanned(primary.label)} vs your ${keyMetric(compare.cents)} ${stripBanned(compare.label)}`;
  let consequence = "";
  if (loss?.cents != null) {
    const perUnit = stripBanned(loss.perUnit || "per sale");
    // Plain-spoken consequence, no performative "I'd flag" framing — just tell
    // them what happens. The loss is a noun phrase so the perUnit qualifier
    // slots in cleanly whether it is "per sale" or richer like "in margin per sale".
    consequence = ` You'd lose roughly ${keyMetric(loss.cents)} ${perUnit} at these rates`;
  }
  let ctx = "";
  if (context) {
    const bits = [];
    if (context.aov_cents != null) bits.push(`${dollars(context.aov_cents)} average order value`);
    if (context.margin_pct != null) bits.push(`${context.margin_pct}% product margin`);
    if (bits.length) ctx = ` (${bits.join(" at ")})`;
  }
  return `${head} ${fact}.${consequence ? `${consequence}${ctx}.` : ctx ? `${ctx}.` : ""}`;
}

/**
 * Render a list of options per BLOT_FORMAT's parallel-items rule:
 *   - 0 items  → empty string
 *   - 1 item   → inline sentence ("One option: X.")
 *   - 2 items  → inline prose    ("Two options: A or B.")
 *   - 3+ items → markdown bullets (each a full clause)
 *
 * Optional `lead` is prepended on its own line when bullets render. Returns
 * a single string ready to be passed into compose().
 *
 * Note: callers must write items as full clauses. "raise AOV" is too short;
 * "raise the average order value to $400" is the right shape. The primitive
 * does not pad short items — that's a caller voice problem, not a shape one.
 */
export function optionList(items, { lead } = {}) {
  const clean = (items || []).map(stripBanned).map((s) => s == null ? "" : String(s).trim()).filter(Boolean);
  if (clean.length === 0) return "";
  if (clean.length === 1) return `One option: ${clean[0]}.`;
  if (clean.length === 2) return `Two options: ${clean[0]} or ${clean[1]}.`;
  const bullets = clean.map((it) => `- ${it}`).join("\n");
  return lead ? `${stripBanned(lead)}\n\n${bullets}` : bullets;
}

/**
 * Closing call-to-action or question. Single line, terminating punctuation
 * preserved, banned chars stripped. Never use this for a summary of what
 * was just said — the user reads top-to-bottom.
 */
export function nextStep(text) {
  if (!text) return "";
  return stripBanned(String(text)).trim();
}

/**
 * Compose preamble parts into a single chat string. Empty / nullish parts
 * dropped. Joined with double newline to produce visual paragraph breaks.
 * This is the only correct way to assemble multi-paragraph preambles from
 * primitives — callers must not concatenate with their own "\\n\\n".
 *
 * Use compose() when each part is its own paragraph (a receipt sentence,
 * a metricLead, a bullet list, a closing CTA). Use sentences() when the
 * parts belong in the same paragraph as adjacent sentences.
 */
export function compose(parts) {
  return (parts || [])
    .filter(Boolean)
    .map((p) => String(p).trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Join parts as adjacent sentences inside a single paragraph (space
 * separator). Used for short preambles where the receipt, the body, and
 * the CTA all read as one flowing line rather than separate paragraphs —
 * e.g. "Budget set. Plan ready. Sized at $300/day. Say commit to save."
 *
 * Empty / nullish parts dropped + each part trimmed. Pair with receipt()
 * / nextStep() / keyMetric() so banned chars are already stripped from
 * each piece before joining.
 */
export function sentences(parts) {
  return (parts || [])
    .filter(Boolean)
    .map((p) => String(p).trim())
    .filter(Boolean)
    .join(" ");
}

// Test-only escape hatch for internal helpers. Prefer the direct exports
// (stripBanned, dollars) in production code.
export const _internals = { stripBanned, dollars };
