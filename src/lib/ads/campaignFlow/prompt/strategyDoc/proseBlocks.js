/**
 * The parts of the strategy document written in Blot's own words, recorded with the
 * strategy: what it found, the tradeoffs, what to fix before launch, and what is still
 * open. Bullets under a section label, each leading with its fact. Pure.
 */
import { clean, join, label, sentence } from "./docFormat";

/** "Your pixel has 94 leads. That means..." leads with its fact in bold. */
function boldLead(text) {
  const t = sentence(text);
  const at = t.search(/[.!?](\s|$)/);
  if (at === -1 || at === t.length - 1) return `**${t}**`;
  return `**${t.slice(0, at + 1)}** ${t.slice(at + 1).trim()}`;
}

const bullets = (items) => items.filter(Boolean).map((item) => `- ${item}`).join("\n");

export function renderFindingsBlock(ctx) {
  const findings = (ctx?.strategy?.findings || []).map((f) => clean(f?.claim)).filter(Boolean);
  return findings.length ? join(label("What I found"), bullets(findings.map(boldLead))) : "";
}

export function renderFixBlock(ctx) {
  const fixes = (ctx?.strategy?.fix_before_launch || []).filter((f) => clean(f?.problem));
  const line = (f) => [`**${sentence(f.problem)}**`, sentence(f.fix)].filter(Boolean).join(" ");
  return fixes.length ? join(label("Before you launch"), bullets(fixes.map(line))) : "";
}

export function renderStillOpenBlock(ctx) {
  const open = (ctx?.strategy?.still_open || []).filter((o) => clean(o?.missing));
  const line = (o) => [`**${sentence(o.missing)}**`, sentence(o.changes), sentence(o.send)].filter(Boolean).join(" ");
  return open.length ? join(label("Still open"), bullets(open.map(line))) : "";
}
