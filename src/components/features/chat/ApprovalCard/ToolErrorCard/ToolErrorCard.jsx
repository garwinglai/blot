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

export default function ToolErrorCard({ toolError }) {
  if (!toolError?.error) return null;

  const { error, suggestion } = toolError;

  return (
    <div className="mt-2 rounded-lg border border-apricot/40 bg-apricot/5 overflow-hidden">
      <div className="px-3 py-2.5">
        <p className="text-xs font-medium text-apricot">Couldn&apos;t complete</p>
        <p className="mt-0.5 text-xs text-ink">{error}</p>
        {suggestion && (
          <p className="mt-1 text-[11px] text-slate/80">Try: {suggestion}</p>
        )}
      </div>
    </div>
  );
}
