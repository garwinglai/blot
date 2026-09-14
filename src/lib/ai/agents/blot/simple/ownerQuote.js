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
  return normalizeSaid(
    (history || [])
      .filter((m) => m?.role === "user")
      .map((m) => (typeof m?.content === "string" ? m.content : ""))
      .join("  "),
  );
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
 * @param {Array} history — the conversation so far, oldest first
 * @returns {boolean} the owner's last message is an affirmative answering a question
 */
/**
 * Blot asked something and the owner answered it with content.
 *
 * ## ⚠️ THE DIAGNOSIS ENDS IN A QUESTION, SO AGREEMENT IS THE WRONG TEST
 *
 * `confirm_campaign_diagnosis` was gated on `ownerReallySaid` OR `ownerJustAffirmed`,
 * and both look for assent. But the diagnosis beat is instructed to close with
 * exactly one question, so the normal reply is an ANSWER, not a yes. Three live runs
 * in a row settled nothing: on 2026-09-10 Blot asked what the past leads were
 * tracking, the owner replied "trial signup - do you see my other campaign?", and the
 * gate refused because that is 44 characters and not affirmative. `settled_at` stayed
 * null every time, `bypassed_at` got stamped, and no buyer thesis was ever recorded.
 *
 * Answering the question IS engaging with the read. What outcome that engagement
 * represents — approved, corrected, skipped — is the model's call and is recorded
 * honestly; what this decides is only whether the rung may close at all.
 *
 * ⚠️ IT DOES NOT WEAKEN THE LAUNDERING GUARD. A quote the model claims the owner
 * said is still checked against the transcript. This only covers the case where no
 * quote is claimed.
 */
export function ownerAnsweredAQuestion(history) {
  const msgs = (history || []).filter(
    (m) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string",
  );
  const last = msgs[msgs.length - 1];
  const before = msgs[msgs.length - 2];
  if (last?.role !== "user" || before?.role !== "assistant") return false;
  if (!before.content.includes("?")) return false;
  /**
   * ## ⚠️ A QUESTION IS NOT AN ANSWER, AND TREATING IT AS ONE SKIPS THE SUBSTANCE
   *
   * Live 2026-09-12: Blot asked the owner to describe their buyer — what they do today,
   * what they wrongly believe, what stops them. The owner replied "what do you think?".
   * This returned true, the diagnosis rung closed, Blot recorded a buyer thesis it had
   * invented, never showed it, and opened the next beat. The owner asked for advice and
   * got none; the one question they put to Blot in the whole conversation went unanswered.
   *
   * Engaging with a read is what closes this rung. Asking Blot to do the thinking is the
   * opposite of engaging with it — it is the owner saying "I do not know, you tell me",
   * which is a request for work, not a decision.
   */
  if (ownerAskedAQuestion(last.content)) return false;
  // Something was actually said. A bare "?" or an empty turn is not an answer.
  return normalizeSaid(last.content).length >= 2;
}

/**
 * Is the owner's message asking BLOT something, rather than telling it something?
 *
 * ⚠️ NOT JUST A QUESTION MARK. "Leads, but what would you do?" both answers and asks, and
 * the answer in it is real. What this catches is a message whose whole content is a
 * request for Blot's opinion: "what do you think?", "you decide", "what would you do?",
 * "not sure, you pick". Those must never close a rung.
 */
/**
 * Handing the decision back, with or without a question mark. People rarely punctuate
 * these, and every one of them is "I do not know, you tell me".
 */
const HANDS_IT_BACK = /^(you (decide|pick|choose|tell me|choose)|not sure|no idea|i don'?t know|idk|up to you|your call|whatever you (think|recommend)|any (thoughts|ideas|advice))\b/;

/**
 * Interrogatives. ⚠️ THESE NEED THE QUESTION MARK and the earlier version did not require
 * it, which made "how about $50/day" — a real answer, and a common way to give one — read
 * as a deflection. The rung would then refuse to record the number they had just named,
 * which is the exact failure this whole file exists to stop, arriving from the other side.
 */
const INTERROGATIVE = /^(what|which|who|how|why|when|where|do you|can you|could you|would you|should i)\b/;

export function ownerAskedAQuestion(content) {
  const text = String(content || "").trim();
  if (!text) return false;
  const said = normalizeSaid(text);
  if (!said) return false;
  /**
   * ⚠️ SHORT MESSAGES ONLY. A long reply that happens to end in a question has usually
   * answered the thing first — "website, and do you think the form converts better?"
   * carries a real decision, and refusing to record it would reopen a rung the owner has
   * genuinely closed. The pure deflections this exists for are all brief.
   */
  if (said.length > 60) return false;
  if (HANDS_IT_BACK.test(said)) return true;
  if (!text.endsWith("?")) return false;
  return INTERROGATIVE.test(said) || said.split(" ").length <= 8;
}

/**
 * The owner's most recent message, verbatim.
 *
 * For `owner_said` on a strategy field, which exists so a later turn can quote the
 * agreement back in THEIR words rather than Blot's paraphrase of them. Verbatim is the
 * whole point — see this file's header on why a paraphrase is not evidence.
 */
export function lastUserText(history) {
  const last = (history || []).filter(
    (m) => m?.role === "user" && typeof m?.content === "string",
  ).pop();
  return last?.content?.trim() || null;
}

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

/**
 * A plain yes to Blot's last message, which asked a question or offered the Go button.
 * Stricter than ownerJustAffirmed because it agrees a whole plan: "yes but make it $400"
 * is a change, not a go.
 */
export function ownerSaidGo(history) {
  const msgs = (history || []).filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string");
  const last = msgs.at(-1);
  const before = msgs.at(-2);
  if (last?.role !== "user" || before?.role !== "assistant") return false;
  if (!before.content.includes("?") && !/\]\(\/action\/go\)/i.test(before.content)) return false;
  const said = normalizeSaid(last.content);
  return GO.test(said) && !QUALIFIED.test(said) && said.split(" ").length <= 5;
}
