"use client";

import BranchPointsList from "./BranchPointsList";
import OwnershipCard from "./OwnershipCard";
import RestraintList from "./RestraintList";
import PlaybookVersionsList from "./PlaybookVersionsList";
import SourceInputsSnapshotCard from "./SourceInputsSnapshotCard";

// v5 tab content for the AdvancedDetails surface. Composes the read-only
// v5 declarations: branch_points, ownership, restraint, playbook_versions,
// source_inputs_snapshot. Per master Section 3 + 4 + 10 + 15 + 19 these
// are all locked-at-approval contract fields; surface here is purely
// informational so the user can audit the frozen plan shape.
export default function V5DetailsTab({ v5 }) {
  if (!v5) return null;
  return (
    <div className="space-y-5">
      <Section title="What Blot watches">
        <BranchPointsList branchPoints={v5.branchPoints} />
      </Section>
      <Section title="Who acts on what">
        <OwnershipCard ownership={v5.ownership} />
      </Section>
      <Section title="What we're not doing">
        <RestraintList restraint={v5.restraint} />
      </Section>
      <Section title="Source inputs snapshot">
        <SourceInputsSnapshotCard snapshot={v5.sourceInputsSnapshot} />
      </Section>
      <Section title="Pinned playbook versions">
        <PlaybookVersionsList playbookVersions={v5.playbookVersions} />
      </Section>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h4 className="text-[11px] uppercase tracking-wide text-slate/65 mb-2">{title}</h4>
      {children}
    </section>
  );
}
