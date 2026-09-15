/**
 * Saved facts as indented plain lines for the prompt.
 *
 * One serializer instead of a template per section, so a field added to a section
 * reaches Blot without anyone remembering to print it. Money is read from its display
 * string, never raw cents, and empty values are left out rather than printed as
 * "none", which reads as a finding. Pure.
 */
import { formatMoney } from "@/lib/utils/money";

// unit_economics and budget_verdict are verdicts ("loss_making_at_projection", "inadequate") on
// numbers that are only goals, so they stay out of what Blot reads; the figures they judge don't.
const SKIP = new Set(["missing", "id", "ad_set_id", "campaign_id", "tagged_product_id", "candidates", "cents", "range", "sources", "matcher_ran", "basis", "unit_economics", "budget_verdict"]);

const isEmpty = (v) => v == null || v === "" || (Array.isArray(v) && v.every(isEmpty))
  || (typeof v === "object" && !Array.isArray(v) && Object.values(v).every(isEmpty));

const label = (key) => key.replace(/_display$/, "").replace(/_/g, " ");

const scalar = (v) => (v === true ? "yes" : v === false ? "no" : String(v));

export function factLines(value, indent = "") {
  const lines = [];
  for (const [key, v] of Object.entries(value || {})) {
    if (SKIP.has(key) || key.endsWith("_cents") || isEmpty(v)) continue;
    if (Array.isArray(v)) {
      if (v.every((x) => typeof x !== "object")) {
        lines.push(`${indent}${label(key)}: ${v.filter((x) => !isEmpty(x)).map(scalar).join("; ")}`);
      } else {
        lines.push(`${indent}${label(key)}:`);
        for (const item of v.filter((x) => !isEmpty(x))) {
          const [first, ...rest] = factLines(item, `${indent}  `);
          if (first) lines.push(`${indent}- ${first.trimStart()}`, ...rest);
        }
      }
    } else if (typeof v === "object") {
      lines.push(`${indent}${label(key)}:`, ...factLines(v, `${indent}  `));
    } else {
      lines.push(`${indent}${label(key)}: ${scalar(v)}`);
    }
  }
  return lines;
}

/** Every top-level cents figure as money, which is the only form Blot quotes. */
export function withMoney(value, currency = "USD") {
  const out = {};
  for (const [key, v] of Object.entries(value || {})) {
    if (!key.endsWith("_cents")) { out[key] = v; continue; }
    const base = key.slice(0, -"_cents".length);
    if (v?.low > 0 && v?.high > 0) out[`${base}_display`] = `${formatMoney(v.low, currency)} to ${formatMoney(v.high, currency)}`;
    else if (Number.isFinite(v)) out[`${base}_display`] = formatMoney(v, currency);
  }
  return out;
}
