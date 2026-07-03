"use client";

export const ERROR_PANEL_LINKS = [
  { pattern: /meta.*not (found|connected)|no meta account|connect.*meta/i, panel: "settings", label: "Connect Meta" },
  { pattern: /no campaigns found|create a campaign first/i, panel: "campaigns", label: "View campaigns" },
  { pattern: /no assets|no images uploaded/i, panel: "assets", label: "Add assets" },
  { pattern: /brand kit.*not set|no brand (kit|colors|identity)/i, panel: "brandkit", label: "Set up brand kit" },
  { pattern: /no products|products not found/i, panel: "products", label: "Add products" },
];

export function getPanelLink(error) {
  for (const { pattern, panel, label } of ERROR_PANEL_LINKS) {
    if (pattern.test(error)) return { panel, label };
  }
  return null;
}

// Map an internal tool error to a CLIENT-FACING line. The raw error string is
// written for the LLM (to self-correct) and for our logs — it is developer talk
// (UUIDs, [MENTIONS], schema names) and must never reach the user. Anything not
// specifically categorized falls back to a calm, generic message.
export function toClientMessage(error = "") {
  const e = String(error).toLowerCase();
  if (/throttl|rate.?limit|\b429\b|too many requests/.test(e)) {
    return "That hit a busy moment. Give it a few seconds and try again.";
  }
  if (/timeout|timed out|deadline/.test(e)) {
    return "That took too long to come back. Try again in a moment.";
  }
  if (/network|fetch failed|econn|socket|unreachable/.test(e)) {
    return "I couldn't reach that service just now. Try again in a moment.";
  }
  return "I couldn't finish that step just now. Try again in a moment, or tell me another way to go about it.";
}

export default function ToolErrorCard({ toolError }) {
  if (!toolError?.error) return null;

  return (
    <div className="mt-2 rounded-lg border border-apricot/40 bg-apricot/5 overflow-hidden">
      <div className="px-3 py-2.5">
        <p className="text-xs font-medium text-apricot">Couldn&apos;t complete</p>
        <p className="mt-0.5 text-xs text-ink">{toClientMessage(toolError.error)}</p>
      </div>
    </div>
  );
}
