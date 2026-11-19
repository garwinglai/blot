/**
 * Did the owner actually say this?
 *
 * ⚠️ WHY EVIDENCE AND NOT ASSERTION. Blot is allowed to override several defaults
 * that protect the owner's own work — not copying an image they shared, or
 * regenerating a finished ad instead of running it. Every one of those overrides
 * used to be free: the model stated a reason and the reason was accepted.
 *
 * A guard with a free opt-out is one the model learns to route around rather than
 * fix, and this repo has watched it happen twice. Dogfooded 2026-08-14, the model
 * excused an unclaimed reference by telling the owner "that screenshot doesn't
 * have a saved asset ID in your library" — false, the id was printed in the very
 * refusal it had just read, and the owner had never said anything like it.
 *
 * So a reason is only evidence if it can be checked against what the owner really
 * typed. Paraphrase fails. Invention fails. The model's own reasoning fails. Only
 * their words count.
 *
 * ⚠️ IT FAILS OPEN WITH NO HISTORY, deliberately. A check that cannot run must not
 * refuse every legitimate override — that turns a safeguard into an outage. On a
 * real turn there is always history.
 */

/** Punctuation- and case-insensitive, so quoting style never decides a gate. */
export function normalizeSaid(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}


/**
 * The conversation INCLUDING what the owner just typed.
 *
 * ## ⚠️ EVERY GATE IN THIS FILE WAS READING A TRANSCRIPT THAT ENDED WITH BLOT
 *
 * `/api/chat/stream` fetches `chat_messages` in parallel with the credit check and
 * inserts the user's new row several hundred lines later, so the `history` every tool
 * receives STOPS AT BLOT'S PREVIOUS REPLY. The current message rides separately as
 * `userMessage`.
 *
 * That quietly broke every position-sensitive check here. `ownerJustAffirmed` and
 * `ownerAnsweredAQuestion` both require `last.role === "user"` — with the current message
 * missing, the last entry is the ASSISTANT, so both returned false on precisely the turn
 * they exist to recognise. And `ownerWords` built its haystack from every user message
 * EXCEPT the one a quote is almost always drawn from, so `ownerReallySaid` rejected real
 * quotes from the current turn.
 *
 * That is the shape of several separate symptoms: confirm tools refusing with "they have
 * not agreed yet" on the turn the owner agreed, and rungs re-proposing what was just
 * answered. Live 2026-09-12 the owner replied "leads sounds right" to a direct question
 * and the objective was still recorded as an unanswered proposal.
 *
 * ⚠️ IDEMPOTENT ON PURPOSE. A caller whose history already ends with this message must
 * not get it twice — a doubled last turn would make "yes" look like "yes yes" and shift
 * every position this file reasons about.
 */
export function withCurrentUserMessage(history, content) {
  const text = typeof content === "string" ? content : "";
  if (!text.trim()) return history || [];
  const list = history || [];
  const last = list[list.length - 1];
  if (last?.role === "user" && typeof last.content === "string"
    && normalizeSaid(last.content) === normalizeSaid(text)) {
    return list;
  }
  return [...list, { role: "user", content: text }];
}

/**
 * Everything the OWNER typed this conversation, normalized into one haystack.
 * Assistant turns are excluded on purpose: the model quoting itself is exactly
 * the failure this exists to catch.
 */
export function ownerWords(history) {
  return normalizeSaid(ownerTyped(history));
}

/**
 * The same haystack, UNNORMALIZED.
 *
 * ⚠️ `normalizeSaid` strips every non-alphanumeric character, which is right for the
 * quote gates — punctuation must never decide whether the owner said a thing — and wrong
 * for a check about numbers: it turns "$3,000" into "3 000", so a currency symbol the
 * owner really typed is gone before anything can look for it. Same source, no normalizing.
 */
export function ownerTyped(history) {
  return (history || [])
    .filter((m) => m?.role === "user")
    .map((m) => (typeof m?.content === "string" ? m.content : ""))
    .join("  ");
}

/**
 * True when `quote` is really something the owner typed.
 *
 * ⚠️ THE 8-CHARACTER FLOOR IS LOAD-BEARING. Without it "ok" or "no" matches half
 * of any conversation by accident, and the gate is decorative.
 *
 * @param {string} said   — output of ownerWords(history)
 * @param {string} quote  — the words the model attributes to the owner
 */
export function ownerReallySaid(said, quote) {
  const q = normalizeSaid(quote);
  if (!q) return false;
  if (!said) return true; // no history to check against — fail open, see header
  return q.length >= 8 && said.includes(q);
}

/**
 * An idea Blot shaped with the owner: every line in quotes is one Blot put in front of them in a
 * recent reply, so the version they said go to is theirs.
 *
 * ⚠️ AN AGREED LINE WAS DROPPED (live 2026-10-26): Blot proposed "Airport to dinner. Same shoes."
 * and a split, the owner said go, and theirOwnWords swapped the agreed picture for the owner's
 * first message, so the ad came back one scene with no words. Evidence, not assertion: a line
 * Blot never showed them does not pass, and a description with no quoted line falls through. Pure.
 */
export function shapedWithBlot(history, text) {
  const lines = [...String(text || "").matchAll(/["“]([^"”]{3,})["”]/g)].map((m) => normalizeSaid(m[1])).filter(Boolean);
  if (!lines.length) return false;
  const shown = (history || []).filter((m) => m?.role === "assistant" && typeof m.content === "string").slice(-4)
    .map((m) => normalizeSaid(m.content)).join(" ");
  return lines.every((line) => shown.includes(line));
}

/**
 * A picture or line Blot itself put in front of the owner in a recent reply, word for word, so an
 * owner agreeing to it agrees to that (owner call 2026-10-28: the pictures are talked through
 * before the build). The same 8-character floor as ownerReallySaid. Pure.
 */
export function blotShowed(history, text) {
  const q = normalizeSaid(text);
  if (!q || q.length < 8) return false;
  return (history || []).filter((m) => m?.role === "assistant" && typeof m.content === "string").slice(-4)
    .some((m) => normalizeSaid(m.content).includes(q));
}

/**
 * What the owner wrote, when the model hands over its retelling of it.
 *
 * ⚠️ A RETELLING IS NOT THEIR WORDS (dogfood 2026-10-11). Asked to pass the picture the owner
 * described "in their own words", the chat passed "a kid in a Halloween costume reaching into a
 * candy basket on a front porch, grabbing an UNREAL chocolate peanut butter cup" for "a kid in a
 * costume grabs an unreal from a basket on a porch for halloween", and the product name it added
 * was drawn as a sign. A quote they really typed is kept. Otherwise it is their own recent message
 * that the retelling shares the most words with (three at least, so "generate one" never stands
 * in for a description), and the quote itself when none does.
 */
export function theirOwnWords(history, quote) {
  const text = String(quote || "").trim();
  if (!text || ownerReallySaid(ownerWords(history), text) || shapedWithBlot(history, text)) return text;
  const words = (t) => new Set(normalizeSaid(t).split(" ").filter((w) => w.length > 2));
  const theirs = words(text);
  const shared = (t) => [...words(t)].filter((w) => theirs.has(w)).length;
  const recent = (history || []).filter((m) => m?.role === "user" && typeof m.content === "string").slice(-4);
  const best = recent.reduce((top, m) => (shared(m.content) > shared(top?.content || "") ? m : top), null);
  return best && shared(best.content) >= 3 ? best.content.trim() : text;
}

/**
 * Did the owner just say YES to the question Blot asked?
 *
 * ⚠️ WHY A QUOTE GATE ALONE DEADLOCKS. `ownerReallySaid` needs 8+ characters that
 * appear verbatim in what the owner typed. People do not answer a yes/no question
 * that way — they type "yes". So an image the owner has plainly told Blot to
 * ignore can never be excused: the model quotes a paraphrase, the gate refuses,
 * the refusal says "ASK them", the owner says "yes", and it goes round again.
 *
 * Live 2026-08-18 that ran three times in four minutes on the same image, each
 * message opening by acknowledging the owner had already answered. Nothing was
 * drafted and the campaign never got built.
 *
 * So a yes counts — but only a REAL one, and only in the one position where it
 * means what the model says it means: the owner's latest message, answering a
 * question Blot actually asked on the turn before. Anywhere else it is a yes to
 * something else, which is the thing this file exists to catch.
 */

/** Short, unambiguous ways people say yes. Matched on the whole message, not inside it. */
const AFFIRMATIVE = /^(y|ya|yes|yep|yeah|yup|sure|ok|okay|correct|right|confirmed?|agreed?|sounds good|go|go ahead|do it|lets do it|thats right|exactly|please do)\b/;

/**
 * The owner's most recent message, verbatim, so an agreement can be quoted back in their
 * words rather than Blot's paraphrase of them.
 */
export function lastUserText(history) {
  const last = (history || []).filter(
    (m) => m?.role === "user" && typeof m?.content === "string",
  ).pop();
  return last?.content?.trim() || null;
}

/**
 * @param {Array} history — the conversation so far, oldest first
 * @returns {boolean} the owner's last message is an affirmative answering a question
 */
export function ownerJustAffirmed(history) {
  const msgs = (history || []).filter(
    (m) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string",
  );
  const last = msgs[msgs.length - 1];
  const before = msgs[msgs.length - 2];
  if (last?.role !== "user" || before?.role !== "assistant") return false;
  // Blot has to have ASKED something. A yes volunteered against a statement is
  // agreement with the statement, not an answer about an image.
  if (!before.content.includes("?")) return false;
  // Long replies carry their own content and should be quoted, not waved through
  // on their first word — "yes, but use the coffee one for ad 2" is not consent
  // to drop the coffee one.
  const said = normalizeSaid(last.content);
  return said.length > 0 && said.length <= 40 && AFFIRMATIVE.test(said);
}

const GO = /^(y|ya|yes|yep|yeah|yup|sure|ok|okay|go|go ahead|do it|lets do it|lets go|looks good|sounds good|love it|perfect|great|ship it|build it|approved?|agreed?)\b/;
const QUALIFIED = /\b(but|except|change|instead|only|dont|not|no|wait|actually|before|if)\b|\d/;
const GO_BUTTON = /\]\(\/action\/go\)/i;
const GO_BUTTON_LABELS = /\[([^\]]+)\]\(\/action\/go\)/gi;

/**
 * A plain yes to Blot's last message, which asked a question or offered the go button.
 * Stricter than ownerJustAffirmed because it agrees a whole plan: "yes but make it $400"
 * is a change, not a go. A tap on the button sends its label, so the label of a button
 * that message offered counts word for word, and so does `buttonLabel`. Reading the offered
 * label keeps a button on screen working after its wording changes.
 */
export function ownerSaidGo(history, { buttonLabel = null } = {}) {
  const msgs = (history || []).filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string");
  const last = msgs.at(-1);
  const before = msgs.at(-2);
  if (last?.role !== "user" || before?.role !== "assistant") return false;
  const offeredButton = GO_BUTTON.test(before.content);
  if (!before.content.includes("?") && !offeredButton) return false;
  const said = normalizeSaid(last.content);
  const offered = offeredButton ? [...before.content.matchAll(GO_BUTTON_LABELS)].map((m) => normalizeSaid(m[1])) : [];
  if (offered.includes(said) || (offeredButton && buttonLabel && said === normalizeSaid(buttonLabel))) return true;
  return GO.test(said) && !QUALIFIED.test(said) && said.split(" ").length <= 5;
}

/**
 * What the owner said in this chat, newest last and bounded, for the claims check (judgeClaims):
 * a claim they made here is theirs to make. Pure.
 */
export const ownerSaidInChat = (history, current) => String(ownerTyped(withCurrentUserMessage(history, current)) || "").slice(-3000);
