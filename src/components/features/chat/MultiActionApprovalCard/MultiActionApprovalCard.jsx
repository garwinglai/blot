"use client";

import { useState } from "react";
import { mutate } from "swr";
import { Button } from "@/components/ui/Button";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * MultiActionApprovalCard — Phase 4E.2.
 *
 * Renders when the user asks Blot for multiple actions in one message
 * (e.g., "pause this campaign and duplicate it"). Each action is a row
 * with its own approve/deny toggle. One submit button at the bottom
 * executes only the approved rows.
 *
 * Design intent: deliberate, explicit per-row decision-making. User can
 * veto one proposal and keep the other without canceling the whole batch.
 */

const ACTION_VERBS = {
  pause: "Pause",
  resume: "Resume",
  scale: "Scale budget",
  duplicate: "Duplicate",
  revert: "Revert budget",
  archive: "Archive (permanent)",
};

export default function MultiActionApprovalCard({
  pendingAction,
  messageId,
  appliedStatus = null,
  appliedResult = null,
  onApplied,
  onDismissed,
  onRefetchMessages,
}) {
  const actions = pendingAction?.payload?.actions || [];

  const initialPhase = appliedStatus === "applied"
    ? "done"
    : appliedStatus === "dismissed"
      ? "dismissed"
      : "idle";

  // Per-row state: approved by default (user opts OUT of individual rows)
  const [rowDecisions, setRowDecisions] = useState(
    () => actions.reduce((acc, a) => { acc[a.row_id] = "approve"; return acc; }, {})
  );
  const [phase, setPhase] = useState(initialPhase);
  const [rowResults, setRowResults] = useState(appliedResult?.row_results || {});
  const [errorMessage, setErrorMessage] = useState(null);
  const { openPanel } = useWorkspace();

  const messageReady = Boolean(messageId) && !String(messageId).startsWith("temp-");

  async function persistStatus(status, extra = {}) {
    if (!messageReady) return;
    try {
      await fetch(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pending_action_status: status,
          applied_changes: extra,
        }),
      });
      onRefetchMessages?.();
    } catch (err) {
      console.error("[MultiActionApprovalCard] persistStatus failed", err);
    }
  }

  async function handleSubmit() {
    if (!messageReady) return;
    setPhase("applying");
    setErrorMessage(null);

    const approved = actions.filter((a) => rowDecisions[a.row_id] === "approve");
    if (approved.length === 0) {
      // Treat "all denied" as a dismissal
      setPhase("dismissed");
      await persistStatus("dismissed", { reason: "all_rows_denied" });
      onDismissed?.();
      return;
    }

    const results = {};
    for (const action of approved) {
      try {
        const res = await fetch("/api/campaign-actions/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action_type: action.action_type,
            entity_type: action.entity_type,
            entity_id: action.entity_id,
            params: action,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          results[action.row_id] = { status: "error", error: data?.error || `Failed (${res.status})` };
        } else {
          results[action.row_id] = {
            status: "success",
            summary: buildResultSummary(action, data),
            ...(data?.result || {}),
            ...(data?.new_plan_id && { new_plan_id: data.new_plan_id }),
          };
        }
      } catch (err) {
        results[action.row_id] = { status: "error", error: err?.message || "Network error" };
      }
    }

    // Mark denied rows explicitly so the done state reflects them
    for (const action of actions) {
      if (rowDecisions[action.row_id] === "deny") {
        results[action.row_id] = { status: "denied" };
      }
    }

    setRowResults(results);
    setPhase("done");

    // SWR refresh — invalidate campaign/health/history caches that might have changed
    mutate(
      (key) => typeof key === "string" && (
        key.includes("/api/meta/campaigns")
        || key.includes("/api/campaigns/health")
        || key.includes("/api/campaigns?")
        || actions.some((a) => a.entity_id && key.includes(String(a.entity_id)))
      ),
      undefined,
      { revalidate: true }
    );

    await persistStatus("applied", {
      row_results: results,
      row_decisions: rowDecisions,
    });
    onApplied?.(results);
  }

  async function handleCancel() {
    setPhase("dismissed");
    await persistStatus("dismissed", { reason: "user_canceled" });
    onDismissed?.();
  }

  function toggleRow(rowId) {
    setRowDecisions((prev) => ({
      ...prev,
      [rowId]: prev[rowId] === "approve" ? "deny" : "approve",
    }));
  }

  // ── Terminal states ──────────────────────────────────────────────────

  if (phase === "done") {
    return (
      <Shell>
        <p className="text-[10px] uppercase tracking-[0.12em] text-slate/55 mb-2">Actions — done</p>
        <div className="space-y-2">
          {actions.map((action) => {
            const r = rowResults[action.row_id];
            return (
              <RowDone key={action.row_id} action={action} result={r} openPanel={openPanel} />
            );
          })}
        </div>
      </Shell>
    );
  }

  if (phase === "dismissed") {
    return (
      <Shell>
        <p className="text-[10px] uppercase tracking-[0.12em] text-slate/55 mb-2">Actions</p>
        <p className="text-[11px] italic text-slate/60">Dismissed — no actions executed.</p>
      </Shell>
    );
  }

  // ── Active (idle or applying) state ──────────────────────────────────

  const approvedCount = Object.values(rowDecisions).filter((d) => d === "approve").length;

  return (
    <Shell>
      <p className="text-[10px] uppercase tracking-[0.12em] text-slate/55 mb-2">
        Proposed actions ({actions.length})
      </p>
      <div className="space-y-2">
        {actions.map((action) => (
          <RowPending
            key={action.row_id}
            action={action}
            decision={rowDecisions[action.row_id]}
            onToggle={() => toggleRow(action.row_id)}
            disabled={phase === "applying"}
          />
        ))}
      </div>

      {errorMessage && <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>}

      <div className="mt-3 flex items-center justify-end gap-2">
        {!messageReady && <span className="mr-auto text-[10px] text-slate/50 italic">saving</span>}
        <Button
          variant="ghost"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleCancel}
          disabled={phase === "applying"}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleSubmit}
          loading={phase === "applying"}
          disabled={phase === "applying" || !messageReady}
        >
          Submit ({approvedCount})
        </Button>
      </div>
    </Shell>
  );
}

// ── Row components ─────────────────────────────────────────────────────

function RowPending({ action, decision, onToggle, disabled }) {
  const summary = buildActionSummary(action);
  const isDenied = decision === "deny";
  const warnings = Array.isArray(action.warnings) ? action.warnings : [];
  return (
    <div className={`px-3 py-2 rounded-md border ${isDenied ? "border-slate/10 bg-slate/3 opacity-60" : "border-slate/15"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-medium text-ink">
            {ACTION_VERBS[action.action_type] || action.action_type}
            {action.entity_name ? <span className="text-slate/70 font-normal"> — {action.entity_name}</span> : null}
          </p>
          {summary && (
            <p className={`text-[11px] mt-0.5 ${isDenied ? "line-through text-slate/50" : "text-slate/70"}`}>
              {summary}
            </p>
          )}
          {action.reason && !isDenied && (
            <p className="text-[11px] mt-0.5 text-slate/60 italic">{action.reason}</p>
          )}
        </div>
        <div className="flex gap-1 shrink-0">
          <button
            type="button"
            onClick={() => { if (!disabled && decision !== "approve") onToggle(); }}
            disabled={disabled}
            className={`px-2 py-1 text-[10px] rounded-md transition-colors ${decision === "approve" ? "bg-sky text-paper" : "bg-slate/10 text-slate hover:bg-slate/15"}`}
          >
            Approve
          </button>
          <button
            type="button"
            onClick={() => { if (!disabled && decision !== "deny") onToggle(); }}
            disabled={disabled}
            className={`px-2 py-1 text-[10px] rounded-md transition-colors ${decision === "deny" ? "bg-apricot text-paper" : "bg-slate/10 text-slate hover:bg-slate/15"}`}
          >
            Deny
          </button>
        </div>
      </div>
      {warnings.length > 0 && !isDenied && (
        <div className="mt-2 space-y-1 rounded-md border border-amber-500/20 bg-amber-50/40 px-2 py-1.5">
          {warnings.map((w, i) => (
            <div key={i}>
              <p className="text-[11px] text-ink/80 leading-relaxed">{w.text}</p>
              {w.sources_cited && w.sources_cited.length > 0 && (
                <p className="text-[9px] text-slate/60 mt-0.5">
                  {sourceLabel(w.source)} ({w.sources_cited.join(", ")})
                </p>
              )}
              {(!w.sources_cited || w.sources_cited.length === 0) && w.source && (
                <p className="text-[9px] text-slate/60 mt-0.5">{sourceLabel(w.source)}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function sourceLabel(source) {
  switch (source) {
    case "meta_documented": return "Meta documented";
    case "practitioner_consensus": return "Practitioner consensus";
    case "adaptive_math": return "Adaptive math";
    case "blot_design": return "Blot design";
    default: return source || "";
  }
}

function RowDone({ action, result, openPanel }) {
  const verb = ACTION_VERBS[action.action_type] || action.action_type;
  if (!result || result.status === "denied") {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-slate/10">
        <span className="text-[11px] text-slate/50 line-through">
          {verb} — {action.entity_name || action.entity_type}
        </span>
        <span className="text-[10px] text-slate/40 italic ml-auto">denied</span>
      </div>
    );
  }
  if (result.status === "error") {
    return (
      <div className="px-3 py-2 rounded-md border border-apricot/30 bg-apricot/5">
        <p className="text-[11px] text-ink font-medium">
          {verb} — {action.entity_name || action.entity_type}
        </p>
        <p className="text-[11px] text-apricot mt-0.5">Failed: {result.error}</p>
      </div>
    );
  }
  // success
  const newPlanId = result.new_plan_id;
  const newMetaCampaignId = result.new_meta_campaign_id;
  const showDuplicateCta = action.action_type === "duplicate" && (newPlanId || newMetaCampaignId);
  return (
    <div className="px-3 py-2 rounded-md border border-slate/15">
      <p className="text-[11px] text-ink">
        {verb} — {action.entity_name || action.entity_type}
      </p>
      {result.summary && <p className="text-[11px] text-slate/60 italic mt-0.5">{result.summary}</p>}
      {showDuplicateCta && (
        <button
          type="button"
          onClick={() => {
            if (newPlanId) openPanel("plan", { planId: newPlanId });
            else openPanel("campaigns", { campaignId: newMetaCampaignId });
          }}
          className="mt-1.5 text-[11px] text-sky hover:text-sky/80 underline underline-offset-2"
        >
          {newPlanId ? "Review new plan →" : "Open new campaign →"}
        </button>
      )}
    </div>
  );
}

function Shell({ children }) {
  return (
    <div className="mt-2 rounded-lg border border-slate/15 px-4 py-3">
      {children}
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────

function buildActionSummary(action) {
  if (action.action_type === "scale" || action.action_type === "revert") {
    const from = action.current_budget_cents;
    const to = action.new_budget_cents;
    if (from != null && to != null) {
      return `$${Math.round(from / 100)} → $${Math.round(to / 100)}`;
    }
    return null;
  }
  if (action.action_type === "duplicate") {
    return action.new_name ? `as "${action.new_name}"` : null;
  }
  if (action.action_type === "archive") {
    return "permanent";
  }
  return null;
}

function buildResultSummary(action, data) {
  const result = data?.result || {};
  if (action.action_type === "pause") return "Paused on Meta.";
  if (action.action_type === "resume") return "Resumed on Meta.";
  if (action.action_type === "scale") {
    return `Scaled to $${Math.round((action.new_budget_cents || 0) / 100)}.`;
  }
  if (action.action_type === "revert") {
    return `Reverted to $${Math.round((action.new_budget_cents || 0) / 100)}.`;
  }
  if (action.action_type === "archive") return "Archived on Meta.";
  if (action.action_type === "duplicate") {
    if (result.deep_copy_fallback) return "Duplicate created (structure only).";
    return "Duplicate created as draft.";
  }
  return "Done.";
}
