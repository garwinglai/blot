/**
 * What Blot knows about the page read the owner is looking at.
 *
 * ⚠️ THE FINDINGS, NOT THE PAGE. The screenshots are one-shot: chat history is text, so images from
 * an earlier turn are gone by the next one, and replaying them would cost a vision call per turn to
 * re-establish something already written down. Blot answers "what should I fix first?" from the
 * report it already produced. If the owner wants a fresh look, inspect_website opens the page again.
 *
 * ⚠️ FALLS BACK TO THE MOST RECENT AUDIT. Right after an analysis the owner is looking at a report
 * whose id has only just been written into panel state, and the common next move is to ask about it
 * in chat. Requiring an explicit id would make the obvious question the one Blot could not answer.
 *
 * Never throws — chat degrades to no context rather than failing the turn.
 */

import { platformLine } from "./onDemand/detectPlatform";
import { thirdPartyLine } from "./onDemand/thirdPartyScripts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SEVERITY_LABEL = { critical: "CRITICAL", important: "worth fixing", minor: "minor" };

const VERDICT_LINE = {
  ready: "Blot's verdict: this page is ready for paid traffic.",
  fix_first: "Blot's verdict: this page can work, but the items below are costing conversions.",
  not_ready: "Blot's verdict: do not send paid traffic here yet.",
};

/**
 * @param {boolean} [opts.onScreen=true] Is the owner LOOKING at this report right now? True in the
 *   Landing panel, where the read is the thing on screen. False when a campaign-report card links to
 *   it — there the owner is looking at a one-line move, and the read is behind a button they may
 *   never press.
 *
 *   ⚠️ IT CHANGES WHAT BLOT MAY ASSUME, WHICH IS WHY IT IS NOT COSMETIC. "Do not recite the list back
 *   to them" is right beside someone reading the list and wrong for someone who has not seen it —
 *   there, the findings are the answer, and withholding them leaves Blot describing a document the
 *   owner cannot see.
 */
export async function assembleLandingContext(supabase, userId, auditId = null, { onScreen = true } = {}) {
  try {
    let query = supabase
      .from("landing_page_audits")
      .select("id, url, objective, status, error, verdict, summary, findings, working, speed, platform, third_party, created_at")
      .eq("user_id", userId);

    query = auditId && UUID_RE.test(auditId)
      ? query.eq("id", auditId)
      : query.order("created_at", { ascending: false }).limit(1);

    const { data } = await query.maybeSingle();
    if (!data) return "";

    const heading = onScreen
      ? "## LANDING PAGE ANALYSIS (open in the panel)"
      : "## LANDING PAGE ANALYSIS (Blot's stored read of this page — the owner does NOT have it open)";

    if (data.status !== "ok") {
      return [
        heading,
        `${data.url} — the read did not complete: ${data.error || "unknown reason"}.`,
        "Do not describe this page. Nothing was read.",
      ].join("\n");
    }

    const findings = (data.findings || []).map(
      (f, i) => `${i + 1}. [${SEVERITY_LABEL[f.severity] || f.severity}] ${f.issue} → FIX: ${f.fix}`,
    );

    return [
      heading,
      `Page: ${data.url}${data.objective ? ` — judged for a ${data.objective} campaign` : ""}`,
      `Read on ${new Date(data.created_at).toISOString().slice(0, 10)}.`,
      VERDICT_LINE[data.verdict] || "",
      "",
      data.summary ? `What Blot wrote:\n${data.summary}` : "",
      "",
      findings.length ? `Recommendations, worst money first:\n${findings.join("\n")}` : "No recommendations: the page was clean.",
      (data.working || []).length ? `\nAlready working:\n${data.working.map((w) => `- ${w}`).join("\n")}` : "",
      speedLine(data.speed),
      "",
      // ⚠️ WHY THE ANSWER TO "HOW DO I SPEED THIS UP" WAS HTML. Asked exactly that, Blot handed the
      // owner markup — the only advice available to something that does not know whether they have
      // a theme toggle, a checkbox, or a codebase. Now it either knows, or it asks.
      platformLine(data.platform),
      /**
       * ⚠️ THE REPORT HAD THIS AND CHAT DID NOT, WHICH IS THE SAME SPLIT THAT BROKE THE DESKTOP
       * READING ABOVE. "How do I speed this up" is a chat question, and the answer an owner on
       * Shopify can act on is almost always about a tool they installed rather than a file in their
       * theme. Without the list, chat could only repeat the finding it had already written.
       *
       * ⚠️ chat CAN go into the technical detail the report deliberately leaves out — that was the
       * standing rule when the developer language was pulled from the report: not "never", but "not
       * unprompted, in a document nobody can reply to". Here there is somebody to reply to.
       */
      thirdPartyLine(data.third_party),
      "",
      onScreen
        // The owner is looking at this. Re-listing it back at them is the failure mode here.
        ? "This analysis is ON SCREEN for the owner right now. Answer questions about it and go deeper on any point; do not recite the list back to them."
        : "The owner has NOT seen this read — they clicked a card on the campaign report. Use it to answer them concretely (quote the finding this card came from and what to change), and mention they can open the full analysis with the View page analysis button on that card. Do not claim it is on screen.",
    ]
      .filter(Boolean)
      .join("\n");
  } catch (err) {
    console.error("[assembleLandingContext] failed:", err.message);
    return "";
  }
}

/**
 * The numbers a decision rests on.
 *
 * ⚠️ THE DESKTOP READING WAS DROPPED HERE, so chat could not answer "is it slow on desktop too" —
 * the single most useful follow-up, and the one that decides whether the owner talks to whoever
 * built the page or whoever hosts it. The panel had the pair and the chat did not, which is how the
 * same question got two different depths of answer depending on where it was asked.
 */
function speedLine(speed) {
  const lcpOf = (r) =>
    r?.field?.largest_contentful_paint_ms ?? r?.lab?.largest_contentful_paint_ms ?? null;
  const lcp = lcpOf(speed?.paid) ?? lcpOf(speed?.direct);
  if (!Number.isFinite(lcp)) return "";
  const secs = (ms) => (ms / 1000).toFixed(1);
  const verdict = lcp <= 2500 ? "good" : lcp <= 4000 ? "needs work" : "poor";
  const desktop = lcpOf(speed?.desktop);
  const pair = desktop == null || lcp <= 2500
    ? ""
    : desktop <= 2500
      ? ` It draws in ${secs(desktop)}s on a DESKTOP, so the page is too heavy for a phone rather than slow to serve — that is about what the page loads, not about hosting.`
      : ` It is also ${secs(desktop)}s on a DESKTOP, so it is slow for everyone — that points at hosting or the server, not at anything on the page.`;
  return `\nLoad speed: ${secs(lcp)}s on a phone arriving from an ad (${verdict} by Google's thresholds).${pair}`;
}
