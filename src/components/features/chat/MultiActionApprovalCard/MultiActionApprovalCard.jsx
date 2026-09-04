"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon, CheckIcon, ExclamationCircleIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { revalidateAfterAction } from "../CampaignActionApprovalCard/revalidateAfterAction";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useMoney } from "@/contexts/CurrencyContext";

/**
 * MultiActionApprovalCard — Phase 4E.2, redesigned in 4I.1.
 *
 * User asked Blot for multiple actions ("pause this and duplicate it"). Each
 * action is a row with Include/Skip. One submit runs only included rows.
 *
 * Visual language matches CampaignActionApprovalCard: verb leads, terse
 * primary copy, warnings + detail behind a single "Why?" disclosure per row.
 * Rows are separated by dividers — no nested borders.
 */

const VERB_COPY = {
  pause: "Pause this campaign",
  resume: "Resume this campaign",
  scale: "Increase daily budget",
  revert: "Roll back the budget increase",
  duplicate: "Duplicate this campaign",
  archive: "Archive permanently",
  set_account_spend_cap: "Change account spend limit",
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
  const { money } = useMoney();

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
      setPhase("dismissed");
      await persistStatus("dismissed", { reason: "all_rows_denied" });
      onDismissed?.();
      return;
    }

    const results = {};
    // The parent campaign only exists in the response — an ad or ad-set id cannot yield it
    // client-side, and it is the id every campaign-scoped SWR key is built from.
    const resultsCampaignId = {};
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
          resultsCampaignId[action.row_id] = data?.campaign_id || null;
          results[action.row_id] = {
            status: "success",
            summary: buildResultSummary(action, data, money),
            ...(data?.result || {}),
            ...(data?.new_plan_id && { new_plan_id: data.new_plan_id }),
          };
        }
      } catch (err) {
        results[action.row_id] = { status: "error", error: err?.message || "Network error" };
      }
    }

    for (const action of actions) {
      if (rowDecisions[action.row_id] === "deny") {
        results[action.row_id] = { status: "denied" };
      }
    }

    setRowResults(results);
    setPhase("done");

    // ⚠️ THIS MATCHED ON ENTITY IDS ONLY, so a batch of ad/ad-set moves refreshed none of the
    // campaign-scoped views they changed (`adsets?campaignId=…` never contains a child's id),
    // and it tested "/api/meta/campaigns" while the route is "/api/ads/meta/campaigns" — dead
    // string since the routes moved. The parent campaign comes back per row from the execute
    // response, which is the only place it exists. One mutate for the whole batch: the rows
    // share a campaign, so per-row would re-read the same endpoints n times.
    revalidateAfterAction({
      campaignId: approved.map((a) => resultsCampaignId[a.row_id]),
      entityId: approved.map((a) => a.entity_id),
    });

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

  // ── Terminal: done ────────────────────────────────────────────────────────
  if (phase === "done") {
    return (
      <Shell title="All done">
        <div className="divide-y divide-slate/10">
          {actions.map((action, idx) => {
            const r = rowResults[action.row_id];
            return <RowDone key={action.row_id} action={action} result={r} openPanel={openPanel} isFirst={idx === 0} />;
          })}
        </div>
      </Shell>
    );
  }

  // ── Terminal: dismissed ───────────────────────────────────────────────────
  if (phase === "dismissed") {
    return (
      <Shell title="Suggested changes">
        <p className="text-[12px] italic text-slate">Skipped. Nothing changed.</p>
      </Shell>
    );
  }

  // ── Active ────────────────────────────────────────────────────────────────
  const approvedCount = Object.values(rowDecisions).filter((d) => d === "approve").length;

  return (
    <Shell title={`${actions.length} things to do`} meta="pick what to apply">
      <div className="divide-y divide-slate/10">
        {actions.map((action, idx) => (
          <RowPending
            key={action.row_id}
            action={action}
            decision={rowDecisions[action.row_id]}
            onToggle={() => toggleRow(action.row_id)}
            disabled={phase === "applying"}
            isFirst={idx === 0}
          />
        ))}
      </div>

      {errorMessage && (
        <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>
      )}

      {/* One clear loading state while the message persists — no half-ready buttons. */}
      {!messageReady && (
        <div className="mt-4 flex items-center justify-end gap-2 text-[12px] text-slate">
          <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          Preparing these actions…
        </div>
      )}

      {messageReady && (
        <div className="mt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
            onClick={handleCancel}
            disabled={phase === "applying"}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
            onClick={handleSubmit}
            loading={phase === "applying"}
            disabled={phase === "applying"}
          >
            Run {approvedCount} {approvedCount === 1 ? "action" : "actions"}
          </Button>
        </div>
      )}
    </Shell>
  );
}

// ── Rows ──────────────────────────────────────────────────────────────────

function RowPending({ action, decision, onToggle, disabled, isFirst }) {
  const [open, setOpen] = useState(false);
  const { money } = useMoney();
  const isDenied = decision === "deny";
  const verb = VERB_COPY[action.action_type] || action.action_type;
  const terse = buildTersePrimary(action, money);
  // Reasoning detail only surfaces on proactive rows (Blot-initiated).
  // Reactive rows (user-initiated) skip it — user already knows why.
  const detail = action.is_proactive ? buildDetail(action, money) : null;
  const warnings = Array.isArray(action.warnings) ? action.warnings : [];
  const hasDisclosure = !isDenied && (warnings.length > 0 || detail);

  return (
    <div className={`px-1 ${isFirst ? "pb-3" : "py-3"} ${isDenied ? "opacity-50" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className={`text-[12px] font-semibold text-ink leading-tight ${isDenied ? "line-through" : ""}`}>
            {verb}
            {action.entity_name && (
              <span className="font-normal text-slate"> — {action.entity_name}</span>
            )}
          </p>
          {terse && (
            <p className={`text-[11px] mt-0.5 ${isDenied ? "line-through text-slate" : "text-ink/75"}`}>
              {terse}
            </p>
          )}
          {hasDisclosure && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              disabled={disabled}
              className="mt-1 text-[10px] text-slate hover:text-ink inline-flex items-center gap-1"
            >
              {open
                ? <ChevronUpIcon className="w-3 h-3" />
                : <ChevronDownIcon className="w-3 h-3" />}
              <span className="underline underline-offset-2 decoration-slate/30">
                {warnings.length > 0
                  ? `${warnings.length} ${warnings.length === 1 ? "warning" : "warnings"}${detail ? " · Why?" : ""}`
                  : "Why?"}
              </span>
            </button>
          )}
        </div>
        <ToggleChip
          approved={decision === "approve"}
          onToggle={onToggle}
          disabled={disabled}
        />
      </div>

      {open && !isDenied && (
        <div className="mt-2 space-y-2">
          {warnings.map((w, i) => <WarningChip key={i} warning={w} />)}
          {detail && (
            <div className="pl-3 border-l-2 border-slate/20">
              <p className="text-[11px] text-ink/75 leading-relaxed">{detail}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RowDone({ action, result, openPanel, isFirst }) {
  const verb = VERB_COPY[action.action_type] || action.action_type;

  if (!result || result.status === "denied") {
    return (
      <div className={`px-1 ${isFirst ? "pb-3" : "py-3"} flex items-center gap-2`}>
        <span className="text-[11px] text-slate line-through">
          {verb}{action.entity_name ? ` — ${action.entity_name}` : ""}
        </span>
        <span className="text-[10px] text-slate/40 italic ml-auto">skipped</span>
      </div>
    );
  }

  if (result.status === "error") {
    return (
      <div className={`px-1 ${isFirst ? "pb-3" : "py-3"}`}>
        <p className="text-[12px] font-medium text-ink">
          {verb}{action.entity_name ? ` — ${action.entity_name}` : ""}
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
    <div className={`px-1 ${isFirst ? "pb-3" : "py-3"}`}>
      <div className="flex items-start gap-2">
        <CheckIcon className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-medium text-ink">
            {verb}{action.entity_name ? ` — ${action.entity_name}` : ""}
          </p>
          {result.summary && (
            <p className="text-[11px] text-slate mt-0.5">{result.summary}</p>
          )}
          {showDuplicateCta && (
            <button
              type="button"
              onClick={() => {
                if (newPlanId) openPanel("plan", { planId: newPlanId });
                else openPanel("campaigns", { campaignId: newMetaCampaignId });
              }}
              className="mt-1.5 text-[11px] text-plum hover:text-plum/80 underline underline-offset-2"
            >
              {newPlanId ? "Review new plan →" : "Open new campaign →"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ToggleChip({ approved, onToggle, disabled }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      className={`shrink-0 inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-md text-[11px] font-medium transition-colors ${
        approved
          ? "bg-plum text-on-plum hover:bg-plum/90"
          : "bg-slate/10 text-slate hover:bg-slate/15"
      }`}
    >
      {approved ? (
        <>
          <CheckIcon className="w-3.5 h-3.5" />
          <span>Include</span>
        </>
      ) : (
        <span>Skip</span>
      )}
    </button>
  );
}

function WarningChip({ warning }) {
  const [open, setOpen] = useState(false);
  const headline = warning.headline || shortenText(warning.text);
  const hasMore = warning.text && warning.text !== headline;
  const hasSources = Array.isArray(warning.sources_cited) && warning.sources_cited.length > 0;
  const hasExtra = hasMore || hasSources || warning.source;

  return (
    <div className="border-l-2 border-apricot/70 pl-3 py-0.5">
      <div className="flex items-start gap-2">
        <ExclamationCircleIcon className="w-3.5 h-3.5 text-apricot shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-ink/85 leading-snug">{headline}</p>
          {hasExtra && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="mt-1 text-[10px] text-slate hover:text-ink inline-flex items-center gap-1"
            >
              <span className="underline underline-offset-2 decoration-slate/30">
                {open ? "Hide" : "Why?"}
              </span>
            </button>
          )}
          {open && (
            <div className="mt-1.5 space-y-1">
              {hasMore && (
                <p className="text-[11px] text-ink/75 leading-relaxed">{warning.text}</p>
              )}
              {hasSources && (
                <p className="text-[10px] text-slate">
                  Source: {sourceLabel(warning.source)} · {warning.sources_cited.join(", ")}
                </p>
              )}
              {!hasSources && warning.source && (
                <p className="text-[10px] text-slate">Source: {sourceLabel(warning.source)}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Shell({ title, meta, children }) {
  return (
    <div className="mt-2 rounded-lg border border-slate/15 px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        {meta && (
          <p className="text-[10px] uppercase tracking-[0.12em] text-slate">{meta}</p>
        )}
      </div>
      {children}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────

function buildTersePrimary(p, money) {
  const t = p.action_type;
  if (t === "scale" || t === "revert") {
    const from = Math.round((p.current_budget_cents || 0) / 100);
    const to = Math.round((p.new_budget_cents || 0) / 100);
    if (from && to) {
      const pct = p.increase_pct != null
        ? ` (${p.increase_pct > 0 ? "+" : ""}${p.increase_pct}%)`
        : "";
      return `${money(p.current_budget_cents, { precision: "whole" })}/day → ${money(p.new_budget_cents, { precision: "whole" })}/day${pct}.`;
    }
    return null;
  }
  if (t === "duplicate") {
    return p.new_name ? `New plan: "${p.new_name}". Launches paused so you can review.` : null;
  }
  if (t === "archive") return "I'll stop managing it. Your data stays in Meta.";
  if (t === "pause") return "Ads stop delivering. Resume anytime.";
  if (t === "resume") return "Ads start delivering again.";
  if (t === "set_account_spend_cap") {
    if (p.remove_cap) return "Removes the spending limit on your whole account.";
    return `Sets the limit on your whole account to ${money(p.new_cap_cents, { precision: "whole" })}.`;
  }
  return null;
}

function buildDetail(p, money) {
  const t = p.action_type;
  if (t === "scale" || t === "revert") {
    const bits = [];
    if (p.reason) bits.push(p.reason);
    if (p.baseline_cpa_cents != null) {
      const rise = p.rise_pct;
      if (rise != null) {
        bits.push(
          `Your cost per result before the last increase was ${money(p.baseline_cpa_cents, { precision: "exact" })}. It's now ${rise > 0 ? "up" : "down"} ${Math.abs(rise)}%.`
        );
      } else {
        bits.push(`Your cost per result before scaling was ${money(p.baseline_cpa_cents, { precision: "exact" })}.`);
      }
    }
    return bits.join(" ");
  }
  return p.reason || "";
}

function shortenText(text) {
  if (!text) return "";
  const firstSentence = text.split(/[.!?](\s|$)/)[0];
  if (firstSentence.length < 80) return firstSentence + (text.endsWith(".") ? "." : "");
  return firstSentence.slice(0, 78).trim() + "…";
}

function sourceLabel(source) {
  switch (source) {
    case "meta_documented": return "Meta docs";
    case "practitioner_consensus": return "Consensus";
    case "adaptive_math": return "Blot's math";
    case "blot_design": return "Blot";
    default: return source || "";
  }
}

function buildResultSummary(action, data, money) {
  const result = data?.result || {};
  if (action.action_type === "pause") return "Paused on Meta.";
  if (action.action_type === "resume") return "Resumed on Meta.";
  if (action.action_type === "scale") {
    return `Scaled to ${money(action.new_budget_cents, { precision: "whole" })}.`;
  }
  if (action.action_type === "revert") {
    return `Reverted to ${money(action.new_budget_cents, { precision: "whole" })}.`;
  }
  if (action.action_type === "set_account_spend_cap") {
    return action.remove_cap
      ? "Account spending limit removed on Meta."
      : `Account spending limit set to ${money(action.new_cap_cents, { precision: "whole" })} on Meta.`;
  }
  if (action.action_type === "archive") return "Archived on Meta.";
  if (action.action_type === "duplicate") {
    if (result.deep_copy_fallback) return "Duplicate created (structure only).";
    return "Duplicate created as draft.";
  }
  return "Done.";
}
