/**
 * Blot's written read, split into the findings the report draws one row each.
 *
 * The analyzer writes its body as `## Topic · severity` headings, each followed by a bold one-line
 * point and a short paragraph of why (systemPrompt.js, "What you write"). Keeping that structure
 * inside the existing markdown `body` rather than as new schema fields is deliberate: the structured
 * output sits at Anthropic's grammar-size ceiling (a findings array with five fields was rejected
 * live on 2026-11-18), and every reader of `body` (continuity, the morning check, chat context)
 * keeps working on plain text.
 *
 * ⚠️ OLD READS ARE ESSAYS AND MUST STILL RENDER. Anything that is not wholly in the findings shape
 * returns null, and the report falls back to rendering the markdown as before.
 *
 * Pure. Works on a partial body while the read streams: a finding appears once its heading has.
 */

const HEADING = /^##\s+(.+?)\s*[·•|–—:-]\s*([A-Za-z]+)\s*$/;
const ANY_HEADING = /^#{1,6}\s+/;
const CREATIVE_FENCE = /```creative\s*\n([\s\S]*?)(?:```|$)/g;
const TOPICS = ["Tracking", "Cost", "Funnel", "Ads", "Page", "Plan"];
const SEVERITIES = new Set(["problem", "watch", "good", "note"]);
// The three at-a-glance lines between the verdict and the findings, each shown beside its block.
// Tolerates a bolded label ("**Next:**"), since that is the likeliest drift.
const GLANCE = /^\*{0,2}(Next|Spend|Funnel):\*{0,2}\s*(.+)$/i;

/**
 * @param {string} body - the stored or streaming body (the verdict paragraph already lifted off)
 * @returns {{lead: string, glance: {next?: string, spend?: string, funnel?: string},
 *   findings: Array<{topic: string, severity: string, point: string, detail: string,
 *   adRefs: string[]}>}|null} null when the body is not in the findings shape
 */
export function readFindings(body) {
  if (typeof body !== "string" || !body.trim()) return null;
  const lines = body.split("\n");
  const sections = [];
  const lead = [];
  const glance = {};
  let inFence = false;

  // Mid-stream the last line can be a heading still being written ("## Ads", "## Cost ·") that
  // has not reached its severity yet. That is a finding arriving, not an essay heading.
  const last = lines.length - 1;
  for (const [i, line] of lines.entries()) {
    if (line.trim().startsWith("```")) inFence = !inFence;
    const m = !inFence && HEADING.exec(line.trim());
    if (m) {
      sections.push({ topic: topicOf(m[1]), severity: severityOf(m[2]), text: [] });
      continue;
    }
    // A heading that is not a finding means this is an essay (or a read that drifted off format).
    if (!inFence && ANY_HEADING.test(line.trim())) {
      if (i === last) continue;
      return null;
    }
    const g = !sections.length && GLANCE.exec(line.trim());
    if (g) {
      glance[g[1].toLowerCase()] = g[2].trim();
      continue;
    }
    (sections.length ? sections.at(-1).text : lead).push(line);
  }
  // Mid-stream the glance lines arrive before the first finding, and they are already this shape.
  if (!sections.length && !Object.keys(glance).length) return null;

  return {
    lead: lead.join("\n").trim(),
    glance,
    findings: sections.map(({ topic, severity, text }) => ({ topic, severity, ...splitPoint(text.join("\n")) })),
  };
}

function topicOf(raw) {
  const t = raw.trim();
  return TOPICS.find((k) => k.toLowerCase() === t.toLowerCase()) || t;
}

function severityOf(raw) {
  const s = raw.trim().toLowerCase();
  return SEVERITIES.has(s) ? s : "note";
}

/** The bold opening sentence is the point; the rest is the why. Ad pictures come out by ref. */
function splitPoint(raw) {
  const adRefs = [];
  const text = raw.replace(CREATIVE_FENCE, (_, refs) => {
    for (const r of refs.split(/[\n,]/)) if (r.trim()) adRefs.push(r.trim());
    return "";
  }).trim();
  const bold = /^\*\*(.+?)\*\*\s*/s.exec(text);
  if (bold) return { point: bold[1].trim(), detail: text.slice(bold[0].length).trim(), adRefs };
  // Mid-stream the bold has opened and not closed yet: show the words, never the asterisks.
  if (text.startsWith("**")) return { point: text.slice(2).trim(), detail: "", adRefs };
  // No bold opener: the first sentence stands in, so a slightly-off read still gets a row.
  const first = /^(.+?[.!?])(\s+|$)/s.exec(text);
  if (first) return { point: first[1].trim(), detail: text.slice(first[0].length).trim(), adRefs };
  return { point: text, detail: "", adRefs };
}
