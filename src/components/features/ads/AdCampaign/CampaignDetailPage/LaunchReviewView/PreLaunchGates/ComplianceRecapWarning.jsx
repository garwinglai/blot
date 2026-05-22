"use client";

import GateRow from "./GateRow";

/**
 * Soft warning row for industry-specific compliance policies.
 * Expands to list policy IDs + links to Meta's policy pages.
 *
 * Critical policies get a stronger visual cue (gate.ok=false even when
 * the row is still 'soft' severity overall — see buildComplianceRecap).
 */
export default function ComplianceRecapWarning({ gate }) {
  if (!gate) return null;
  const policies = gate.meta?.policies || [];
  return (
    <GateRow {...gate}>
      {policies.length > 0 && (
        <ul className="mt-2 text-[11px] text-slate space-y-0.5">
          {policies.slice(0, 6).map((p) => (
            <li key={p.id} className="flex items-baseline gap-2">
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full ${
                  p.severity === "critical" ? "bg-apricot-deep" : "bg-amber-500"
                }`}
              />
              <span className="flex-1">
                {p.title}
                {p.policy_url && (
                  <>
                    {" "}
                    <a
                      href={p.policy_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-plum hover:underline"
                    >
                      docs
                    </a>
                  </>
                )}
              </span>
            </li>
          ))}
          {policies.length > 6 && (
            <li className="text-slate/60 pl-3.5">
              + {policies.length - 6} more policies apply
            </li>
          )}
        </ul>
      )}
    </GateRow>
  );
}
