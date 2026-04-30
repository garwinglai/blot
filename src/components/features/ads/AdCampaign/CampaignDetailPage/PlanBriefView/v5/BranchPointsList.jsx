"use client";

// Read-only list of the 11 declared branches per master Section 10.
// Phase B writes these as stubs (trigger_rule empty, playbook_ref string);
// Phase F evaluates them. Surface here is purely informational so the
// user understands what Blot will watch for.
const BRANCH_LABEL = {
  input_drift: "Input drift",
  observability_failure: "Observability failure",
  delivery_failure: "Delivery failure",
  hook_failure: "Hook drop-off",
  click_failure: "Click drop-off",
  lp_failure: "Landing page drop-off",
  atc_failure: "Add-to-cart drop-off",
  checkout_friction: "Checkout friction",
  scale_signal: "Scale signal",
  kill_signal: "Kill signal",
  conflict: "Conflict resolution",
};

export default function BranchPointsList({ branchPoints }) {
  if (!Array.isArray(branchPoints) || branchPoints.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-[11px] text-slate/65 leading-relaxed">
        Blot watches for these {branchPoints.length} signals once your campaign runs.
      </p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
        {branchPoints.map((b, i) => (
          <li key={b.branch_id || i} className="text-[12px] text-ink/75">
            {BRANCH_LABEL[b.branch_id] || b.branch_id}
          </li>
        ))}
      </ul>
    </div>
  );
}
