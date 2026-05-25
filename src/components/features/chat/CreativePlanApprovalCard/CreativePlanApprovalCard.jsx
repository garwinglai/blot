"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

/**
 * CreativePlanApprovalCard — final structure gate before generation.
 *
 * Renders confirm_creative_plan payload: ad count + angles + asset mapping
 * + rationale. Approve hits /api/plans/:id/creative-plan/approve which
 * kicks off runBatch. Then phase status flips to "generating" and the
 * CreativesTab swaps the hero for CreativeGeneratingState.
 *
 * State machine borrows PlanEditApprovalCard's pattern: pending → applying
 * → done (or kept_as_is on dismiss).
 */
export default function CreativePlanApprovalCard({
  pendingAction,
  appliedStatus = null,
  onPersistStatus,
  messageIdReady = true,
}) {
  const payload = pendingAction?.payload || {};
  const proposed = payload.proposed_plan || {};
  const angles = Array.isArray(proposed.angles) ? proposed.angles : [];
  const mapping = Array.isArray(proposed.asset_mapping) ? proposed.asset_mapping : [];
  const gaps = Array.isArray(proposed.gaps) ? proposed.gaps : [];

  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState(null);

  const isDone = appliedStatus === "applied";
  const isKept = appliedStatus === "kept_as_is";

  async function handleApprove() {
    if (!payload.plan_id || !messageIdReady) return;
    setPhase("applying");
    setError(null);
    try {
      const res = await fetch(`/api/plans/${payload.plan_id}/creative-plan/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Approve failed (${res.status})`);
      await onPersistStatus?.({ status: "applied", appliedChanges: { batch_id: data.batch_id, total: data.total } });
      setPhase("done");
    } catch (err) {
      setError(err?.message || "Approve failed");
      setPhase("idle");
    }
  }

  async function handleKeep() {
    await onPersistStatus?.({ status: "kept_as_is", appliedChanges: null });
  }

  return (
    <Shell>
      <Header isDone={isDone} isKept={isKept} adCount={proposed.ad_count} angleCount={angles.length} />
      {proposed.rationale && (
        <p className="text-[12px] text-slate/75 mt-2 leading-relaxed">{proposed.rationale}</p>
      )}
      <AnglesList angles={angles} />
      <AssetMapping mapping={mapping} />
      {gaps.length > 0 && <GapsList gaps={gaps} />}
      {proposed.budget_math_note && (
        <p className="mt-3 text-[11px] text-amber-700 bg-amber-50 px-3 py-2 rounded border border-amber-200">
          {proposed.budget_math_note}
        </p>
      )}
      {!isDone && !isKept && (
        <div className="mt-4 flex items-center gap-2">
          <Button onClick={handleApprove} disabled={phase === "applying" || !messageIdReady}>
            {phase === "applying" ? "Generating…" : `Approve & generate ${proposed.ad_count || ""} ads`.trim()}
          </Button>
          <Button variant="ghost" onClick={handleKeep} disabled={phase === "applying"}>
            Keep discussing
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-[11px] text-red-600">{error}</p>}
    </Shell>
  );
}

function Shell({ children }) {
  return <div className="mt-3 p-4 rounded-lg border border-slate/15 bg-white">{children}</div>;
}

function Header({ isDone, isKept, adCount, angleCount }) {
  if (isDone) return <p className="text-[12px] font-semibold text-emerald-700">Approved — generating {adCount} ads…</p>;
  if (isKept) return <p className="text-[12px] italic text-slate/55">Kept discussing — no generation</p>;
  return (
    <p className="text-[12px] font-semibold text-ink">
      Approve creative plan: {adCount} ad{adCount === 1 ? "" : "s"} across {angleCount} angle{angleCount === 1 ? "" : "s"}
    </p>
  );
}

function AnglesList({ angles }) {
  if (!angles.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {angles.map((a, i) => (
        <div key={i} className="text-[12px]">
          <p className="font-medium text-ink">{a.label}<span className="text-slate/55"> · {a.ad_count_in_angle} ad{a.ad_count_in_angle === 1 ? "" : "s"}{a.awareness_level ? ` · ${a.awareness_level.replace("_", " ")}` : ""}</span></p>
          {a.rationale && <p className="text-slate/70 leading-snug mt-0.5">{a.rationale}</p>}
          {Array.isArray(a.voice_anchor_citations) && a.voice_anchor_citations.length > 0 && (
            <p className="text-[10px] text-slate/55 mt-0.5">cites: {a.voice_anchor_citations.join(" · ")}</p>
          )}
        </div>
      ))}
    </div>
  );
}

function AssetMapping({ mapping }) {
  if (!mapping.length) return null;
  return (
    <div className="mt-3 text-[11px] text-slate/65">
      <p className="font-semibold text-slate/80 mb-1">Asset assignment</p>
      <ul className="space-y-0.5">
        {mapping.map((m) => (
          <li key={m.ad_index}>
            Ad {m.ad_index + 1}: {m.asset_id ? <span className="text-ink">asset assigned</span> : <span className="text-amber-700">needs upload</span>}
            {m.reasoning && <span className="text-slate/55"> — {m.reasoning}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function GapsList({ gaps }) {
  return (
    <div className="mt-3 text-[11px]">
      <p className="font-semibold text-slate/80 mb-1">Gaps to be aware of</p>
      <ul className="space-y-0.5">
        {gaps.map((g, i) => (
          <li key={i} className={
            g.severity === "blocker" ? "text-red-700" : g.severity === "warn" ? "text-amber-700" : "text-slate/65"
          }>
            [{g.severity}] {g.detail}
          </li>
        ))}
      </ul>
    </div>
  );
}
