"use client";

import { eventLabel } from "./labels";

const SEVERITY_LABELS = {
  structure_change: "Campaign structure",
  budget_type_change: "Budget type",
  optimization_change: "What it optimizes for",
  creative_change: "Creative format",
};

/**
 * Merge every advisory source into one deduped list: Blot's reasoning, real downstream
 * cascades, the live-campaign recreation caveat, advisory (non-applyable) suggestions, and
 * viability warnings. The same sentence from two generators collapses to one line. Pure.
 */
export function buildKnowNotes({ reasoning, cascadedChanges, requiresMetaRecreation, suggestions, warnings }) {
  const notes = [];
  const push = (text, label) => {
    const t = (text || "").toString().trim();
    if (t) notes.push({ label: label || null, text: t });
  };

  push(reasoning);
  for (const c of cascadedChanges || []) push(c.reason, SEVERITY_LABELS[c.severity] || null);
  if (requiresMetaRecreation) {
    push("Your campaigns are live on Meta, so this change means archiving the current ones and building new ones.");
  }
  for (const s of suggestions || []) {
    if (s.apply) continue; // applyable ones are rows in the card, not notes
    const move = s.field === "optimization_event" ? `${eventLabel(s.from)} → ${eventLabel(s.to)}` : `${s.from} → ${s.to}`;
    push(s.reason || move);
  }
  for (const w of warnings || []) push(w);

  const seen = new Set();
  return notes.filter((n) => {
    const key = n.text.replace(/\s+/g, " ").trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * What the owner should know before applying, as a few plain lines under the changes. No
 * heading: the card's title already says what this is, and a label over three sentences is
 * a label nobody needs.
 */
export default function CascadeWarning({ reasoning, cascadedChanges, requiresMetaRecreation, suggestions, warnings, tone = "plum" }) {
  const notes = buildKnowNotes({ reasoning, cascadedChanges, requiresMetaRecreation, suggestions, warnings });
  if (!notes.length) return null;
  const rule = tone === "apricot" ? "border-apricot/25" : "border-ink/[0.07]";
  return (
    <div className={`mt-2 space-y-1.5 border-t ${rule} pt-2.5`}>
      {notes.map((n, i) => (
        <p key={i} className="text-[12.5px] leading-relaxed text-ink/70">
          {n.label && <span className="font-medium text-ink">{n.label}: </span>}
          {n.text}
        </p>
      ))}
    </div>
  );
}
