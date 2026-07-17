"use client";

import { useState, useRef, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import DiffRow from "./DiffRow";
import CascadeWarning from "./CascadeWarning";

/**
 * PlanEditApprovalCard — HITL approval surface for plan changes proposed in chat.
 *
 * Four states:
 *  1. pending      — empty checkboxes + adaptive 2-or-3 buttons
 *  2. applying     — sequential row animation, no buttons
 *  3. applied      — checked rows, no buttons (permanent)
 *  4. final-no-op  — faded rows + italic label ("kept as is" or "no action taken")
 *
 * State machine:
 *  - "applied" / "kept_as_is" come from message metadata (persisted, survives reload)
 *  - "stale" comes from a derived isStale prop computed by ChatHistory walk
 *  - "applying" is local state during the API request
 *  - "pending" is the default
 *
 * Three button variants are adaptive:
 *  - Blot has a stronger recommendation → 3 buttons (Blot's version, your version, keep)
 *  - Blot agrees with the user → 2 buttons (Apply, keep)
 */
export default function PlanEditApprovalCard({
  pendingAction,
  isStale = false,
  appliedStatus = null,
  appliedChanges = null,
  onApply,
  onPersistStatus,
  messageIdReady = true,
}) {
  const payload = pendingAction?.payload || {};
  const evaluation = payload.evaluation || {};
  const proposedChanges = payload.changes || [];

  const guardrailViolation = evaluation.guardrailViolation;
  const recommendation = evaluation.recommendation;

  // Context shown on the card: the one-line summary of what the user asked to
  // change, and a verdict-driven accent tone (apricot when something needs
  // attention, plum otherwise) that colors the brand accent + header.
  const summary = payload.summary || null;
  const tone =
    guardrailViolation || evaluation.verdict === "risky" || evaluation.verdict === "bad"
      ? "apricot"
      : "plum";

  const [phase, setPhase] = useState("idle");
  const [rowStatuses, setRowStatuses] = useState([]);
  const [activeChanges, setActiveChanges] = useState(proposedChanges);
  const [errorMessage, setErrorMessage] = useState(null);
  const requestSettledRef = useRef(false);

  // Per-row selection — every change starts checked; the user unchecks any they
  // don't want. Index-aligned with proposedChanges.
  const [included, setIncluded] = useState(() => proposedChanges.map(() => true));
  // Per-row value pick — for a row where Blot recommends a different value, the
  // user can swap to Blot's number. Default false (keep the user's asked value).
  const [useBlot, setUseBlot] = useState(() => proposedChanges.map(() => false));

  // Track mount state so the animation loop bails if the component unmounts
  // mid-apply. Otherwise setState fires on an unmounted component.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isPersistedDone = appliedStatus === "applied" || appliedStatus === "kept_as_is";
  const isFinalNoOp = appliedStatus === "kept_as_is" || (isStale && phase === "idle");

  // Raw Blot-recommended value per field (only where Blot substitutes a different
  // number than the user asked for). Drives the per-row "use Blot's X" swap.
  const blotValueByField = useMemo(() => {
    const map = {};
    for (const rc of recommendation?.changes || []) {
      if (rc.isBlotSubstitution) map[rc.field] = rc.value;
    }
    return map;
  }, [recommendation]);

  // ── Render: applied (persisted, permanent) ─────────────────────────────────
  if (appliedStatus === "applied") {
    const rows = appliedChanges?.length ? appliedChanges : proposedChanges;
    return (
      <Shell summary={summary} tone={tone}>
        {rows.map((c, i) => {
          const display = renderChangeDisplay(c, payload);
          return (
            <DiffRow
              key={`${c.field}-${i}`}
              status="done"
              label={display.label}
              fromDisplay={display.from}
              toDisplay={display.to}
            />
          );
        })}
      </Shell>
    );
  }

  // ── Render: kept-as-is or stale (final no-op) ──────────────────────────────
  if (isFinalNoOp || isPersistedDone) {
    const labelText = appliedStatus === "kept_as_is" ? "kept as is" : "no action taken";
    return (
      <Shell summary={summary} tone={tone}>
        {proposedChanges.map((c, i) => {
          const display = renderChangeDisplay(c, payload);
          return (
            <DiffRow
              key={`${c.field}-${i}`}
              status="muted"
              label={display.label}
              fromDisplay={display.from}
              toDisplay={display.to}
              faded
            />
          );
        })}
        <p className="mt-2 text-[11px] italic text-slate/60">{labelText}</p>
      </Shell>
    );
  }

  // ── Pending or applying ────────────────────────────────────────────────────
  const isApplying = phase === "applying-user";
  // Checkboxes appear whenever the bundle has more than one change (a single
  // change just applies or doesn't). Each row can still swap to Blot's value.
  const selectableRows = proposedChanges.length > 1;
  const noneIncluded = selectableRows && !included.some(Boolean);
  const applyDisabled = isApplying || !!guardrailViolation || !messageIdReady || noneIncluded;

  function toggleRow(i) {
    setIncluded((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
  }
  function toggleBlot(i) {
    setUseBlot((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
  }

  // Resolve one proposed change into what actually applies: Blot's value if the
  // user swapped to it and Blot has one, otherwise the user's asked value.
  function resolveChange(c, i) {
    const blotVal = blotValueByField[c.field];
    if (useBlot[i] && blotVal !== undefined) return { ...c, new_value: blotVal };
    return c;
  }

  async function handleApply() {
    if (applyDisabled) return;
    const changesToApply = proposedChanges
      .map((c, i) => ({ c, i }))
      .filter(({ i }) => !selectableRows || included[i])
      .map(({ c, i }) => resolveChange(c, i));
    if (changesToApply.length === 0) return;
    setActiveChanges(changesToApply);
    setPhase("applying-user");
    setErrorMessage(null);
    requestSettledRef.current = false;

    const initialStatuses = changesToApply.map((_, i) => (i === 0 ? "spinning" : "pending"));
    setRowStatuses(initialStatuses);

    const applyPromise = (async () => {
      try {
        // Per-row swaps already baked the chosen value into each change, so the
        // payload builder treats this as the user's version and records an
        // override only where the applied value still differs from Blot's.
        await onApply(changesToApply, { useBlotVersion: false });
        requestSettledRef.current = true;
        return { ok: true };
      } catch (err) {
        requestSettledRef.current = true;
        return { ok: false, error: err?.message || "Failed to apply changes" };
      }
    })();

    // Sequential animation, hybrid pacing — pause on the last row if the
    // request hasn't settled yet so we never lie about completion.
    const ROW_DURATION_MS = 400;
    for (let i = 0; i < changesToApply.length; i++) {
      await sleep(ROW_DURATION_MS);
      if (!mountedRef.current) return;
      const isLastRow = i === changesToApply.length - 1;
      if (!isLastRow) {
        setRowStatuses((prev) => {
          const next = [...prev];
          next[i] = "done";
          next[i + 1] = "spinning";
          return next;
        });
      } else {
        while (!requestSettledRef.current) {
          // eslint-disable-next-line no-await-in-loop
          await sleep(80);
          if (!mountedRef.current) return;
        }
      }
    }

    const result = await applyPromise;
    if (!mountedRef.current) return;
    if (!result.ok) {
      setRowStatuses((prev) => prev.map(() => "pending"));
      setPhase("idle");
      setErrorMessage(result.error || "Something went wrong.");
      return;
    }

    setRowStatuses((prev) => prev.map(() => "done"));
    setPhase("done");

    if (onPersistStatus) {
      try {
        await onPersistStatus({
          status: "applied",
          appliedChanges: changesToApply,
        });
      } catch (_) {
        // non-fatal
      }
    }
  }

  async function handleKeepAsIs() {
    if (applyDisabled) return;
    setPhase("done");
    if (onPersistStatus) {
      try {
        await onPersistStatus({ status: "kept_as_is", appliedChanges: null });
      } catch (_) {
        // non-fatal
      }
    }
  }

  // Transient "done" view between local apply and the persisted status flowing back
  if (phase === "done" && !isPersistedDone) {
    return (
      <Shell summary={summary} tone={tone}>
        {activeChanges.map((c, i) => {
          const display = renderChangeDisplay(c, payload);
          return (
            <DiffRow
              key={`${c.field}-${i}`}
              status="done"
              label={display.label}
              fromDisplay={display.from}
              toDisplay={display.to}
            />
          );
        })}
      </Shell>
    );
  }

  // ── Active state: pending or applying ──────────────────────────────────────
  return (
    <Shell summary={summary} tone={tone}>
      {(isApplying ? activeChanges : proposedChanges).map((c, i) => {
        const display = renderChangeDisplay(c, payload);
        // A row can swap to Blot's value when Blot recommends a different number.
        const hasBlot = !isApplying && !!display.blotSuggestion;
        const rowUsesBlot = hasBlot && useBlot[i];
        const activeTo = rowUsesBlot ? display.blotSuggestion : display.to;
        const swapLabel = hasBlot
          ? rowUsesBlot
            ? `use your ${display.to}`
            : `use Blot's ${display.blotSuggestion}`
          : null;
        return (
          <DiffRow
            key={`${c.field}-${i}`}
            status={isApplying ? rowStatuses[i] || "pending" : "pending"}
            label={display.label}
            fromDisplay={display.from}
            toDisplay={isApplying ? display.to : activeTo}
            selectable={!isApplying && selectableRows}
            included={included[i]}
            onToggle={() => toggleRow(i)}
            usingBlot={rowUsesBlot}
            swapLabel={swapLabel}
            onToggleBlot={hasBlot ? () => toggleBlot(i) : null}
          />
        );
      })}

      {/* Blot's read on the change — the "why" that makes the decision
          informed. Hidden once applying so the card reads as pure progress,
          and skipped when a guardrail message is already carrying the point. */}
      {!isApplying && !guardrailViolation && evaluation.reasoning && (
        <p className="mt-2.5 pt-2.5 border-t border-slate/10 text-[11.5px] text-slate leading-relaxed">
          {evaluation.reasoning}
        </p>
      )}

      {guardrailViolation && (
        <p className="mt-2 text-[11px] text-apricot-deep">{guardrailViolation.message}</p>
      )}

      <CascadeWarning
        cascadedChanges={evaluation.cascadedChanges}
        requiresMetaRecreation={evaluation.requiresMetaRecreation}
      />

      {errorMessage && <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>}

      <div className="mt-3 flex items-center justify-end gap-2">
        {!messageIdReady && !isApplying && (
          <span className="mr-auto text-[10px] text-slate/50 italic">saving</span>
        )}
        <Button
          variant="secondary"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleApply}
          disabled={applyDisabled}
          loading={phase === "applying-user"}
        >
          {selectableRows && included.some((v) => !v)
            ? `Apply ${included.filter(Boolean).length} selected`
            : "Apply"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleKeepAsIs}
          disabled={isApplying}
        >
          Keep as is
        </Button>
      </div>
    </Shell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Helpers
// ───────────────────────────────────────────────────────────────────────────

/**
 * Single shell — a defined paper surface with a plum (or apricot) left accent
 * that ties the card to the brand, a small header label, and the one-line
 * summary of what's changing for context. All colors are theme tokens so the
 * card re-themes cleanly in dark mode.
 */
function Shell({ children, summary, tone = "plum" }) {
  const accent = tone === "apricot" ? "border-l-apricot/50" : "border-l-plum/40";
  const labelColor = tone === "apricot" ? "text-apricot-deep/80" : "text-plum/70";
  return (
    <div className={`mt-2 rounded-lg border border-slate/15 border-l-2 ${accent} bg-paper px-4 py-3`}>
      <p className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${labelColor} mb-1`}>
        Plan update
      </p>
      {summary && <p className="text-[12.5px] text-ink leading-snug mb-2.5">{summary}</p>}
      {children}
    </div>
  );
}

function renderChangeDisplay(change, payload) {
  const label = humanLabel(change.field);
  const planSnapshot = payload?.plan_snapshot || payload?.planSnapshot || null;
  const evaluation = payload?.evaluation || {};
  const recommendation = evaluation.recommendation;

  const from = planSnapshot ? formatValue(change.field, getNested(planSnapshot, change.field)) : "";
  const to = formatValue(change.field, change.new_value);

  let blotSuggestion = null;
  if (recommendation?.changes) {
    const subst = recommendation.changes.find((rc) => rc.field === change.field && rc.isBlotSubstitution);
    if (subst) blotSuggestion = formatValue(change.field, subst.value);
  }

  return { label, from, to, blotSuggestion };
}

const FIELD_LABELS = {
  budget_cents: "budget",
  budget_period: "budget period",
  "schedule.duration_days": "duration",
  "schedule.start_date": "start date",
  "schedule.end_date": "end date",
  objective: "objective",
  "audience.type": "audience type",
  "audience.description": "audience",
  "success_metrics.target_roas": "target ROAS",
  "success_metrics.target_cpa_cents": "target CPA",
  "success_metrics.kpis": "KPIs",
  margin_percent: "profit margin",
  product_focus: "product focus",
  campaign_name: "campaign name",
  aov_cents: "average order value",
  region: "region",
  optimization_event: "optimization event",
  test_angles: "creative angles",
  test_ads: "ads tested",
  add_ad_set: "new ad set",
};

function humanLabel(field) {
  return FIELD_LABELS[field] || field.replace(/_/g, " ");
}

function formatValue(field, value) {
  // Structural add — new_value is an object; render it as a phrase, and show
  // "—" on the from side (there was no such set before).
  if (field === "add_ad_set") {
    if (value == null) return "—";
    const role = (value && value.role) || "prospecting";
    return `New ${role} ad set`;
  }
  if (value == null || value === "") return "(unset)";
  if (field === "budget_cents" || field === "success_metrics.target_cpa_cents" || field === "aov_cents") {
    return `$${Math.round(value / 100)}`;
  }
  if (field === "schedule.duration_days") return `${value} days`;
  if (field === "success_metrics.target_roas") return `${Number(value).toFixed(1)}x`;
  if (field === "margin_percent") return `${value}%`;
  if (field === "region") return COUNTRY_LABELS[value] || String(value);
  if (field === "optimization_event") return String(value).replace(/_/g, " ").toLowerCase();
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

const COUNTRY_LABELS = {
  US: "United States", CA: "Canada", GB: "United Kingdom", AU: "Australia",
  IE: "Ireland", NZ: "New Zealand", MX: "Mexico", FR: "France", DE: "Germany",
  ES: "Spain", IT: "Italy", NL: "Netherlands", BR: "Brazil", JP: "Japan",
};

function getNested(obj, path) {
  if (!obj || !path) return undefined;
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
