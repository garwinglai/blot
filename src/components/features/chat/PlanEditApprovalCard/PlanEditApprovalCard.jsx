"use client";

import { useState, useRef, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import DiffRow from "./DiffRow";
import CascadeWarning from "./CascadeWarning";
import { useMoney } from "@/contexts/CurrencyContext";

// Cross-tree signal: the plan's "Launch to Meta" button lives in the campaign
// detail page — a SIBLING React tree to the chat, with no shared state. So the
// instant an edit starts applying we fire a window event (scoped by planId) that
// the launch button listens for and disables itself against, and clear it when the
// apply settles. Mirrors the existing blot:* window-event pattern used elsewhere.
function emitPlanApply(planId, active) {
  if (typeof window === "undefined" || !planId) return;
  window.dispatchEvent(
    new CustomEvent(active ? "blot:plan-apply-start" : "blot:plan-apply-done", { detail: { planId } }),
  );
}

/**
 * PlanEditApprovalCard — approval surface for plan changes proposed in chat.
 *
 * Rows are a DISPLAY-ROW model: most changes are one row, but an add_ad_set change
 * expands into an ad-set row PLUS one indented row per ad it will build. Every row
 * is individually selectable, so the user can drop an ad (or the whole set) before
 * applying — Apply passes only the checked ads to generation.
 *
 * Four states: pending (checkboxes + adaptive buttons), applying (row animation),
 * applied (checked, permanent), final-no-op (faded + "kept as is"/"no action").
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

  const summary = payload.summary || null;
  const tone =
    guardrailViolation || evaluation.verdict === "risky" || evaluation.verdict === "bad"
      ? "apricot"
      : "plum";

  const [phase, setPhase] = useState("idle");
  const { money } = useMoney();
  const [rowStatuses, setRowStatuses] = useState([]);
  const [activeChanges, setActiveChanges] = useState(proposedChanges);
  const [errorMessage, setErrorMessage] = useState(null);
  const requestSettledRef = useRef(false);

  // Display rows: add_ad_set → an ad-set row + one row per ad; everything else → one row.
  const pendingRows = useMemo(() => buildDisplayRows(proposedChanges, payload, money), [proposedChanges, payload, money]);
  // Per-row checkbox keyed by stable row key (default checked) + per-field Blot-value swap.
  const [checked, setChecked] = useState(() => Object.fromEntries(pendingRows.map((r) => [r.key, true])));
  const [useBlot, setUseBlot] = useState(() => proposedChanges.map(() => false));

  // Re-strategize follow-ons ("Blot also recommends"). Applyable ones default
  // checked so approving the card applies the whole picture at once; advisory
  // ones (apply: null) render without a checkbox.
  const rethinkSuggestions = payload.rethink?.suggestions || [];
  const [rethinkChecked, setRethinkChecked] = useState(() =>
    Object.fromEntries(rethinkSuggestions.map((s, i) => [i, !!s.apply])),
  );

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isPersistedDone = appliedStatus === "applied" || appliedStatus === "kept_as_is";
  const isFinalNoOp = appliedStatus === "kept_as_is" || (isStale && phase === "idle");

  // Raw Blot-recommended value per field (only where Blot substitutes a different number).
  const blotValueByField = useMemo(() => {
    const map = {};
    for (const rc of recommendation?.changes || []) {
      if (rc.isBlotSubstitution) map[rc.field] = rc.value;
    }
    return map;
  }, [recommendation]);

  // ── Render: applied (persisted, permanent) ─────────────────────────────────
  if (appliedStatus === "applied") {
    const rows = buildDisplayRows(appliedChanges?.length ? appliedChanges : proposedChanges, payload, money);
    return (
      <Shell summary={summary} tone={tone}>
        {rows.map((r) => (
          <DiffRow key={r.key} status="done" indent={r.indent} label={r.label} fromDisplay={r.from} toDisplay={r.to} />
        ))}
      </Shell>
    );
  }

  // ── Render: kept-as-is or stale (final no-op) ──────────────────────────────
  if (isFinalNoOp || isPersistedDone) {
    const labelText = appliedStatus === "kept_as_is" ? "kept as is" : "no action taken";
    const rows = buildDisplayRows(proposedChanges, payload, money);
    return (
      <Shell summary={summary} tone={tone}>
        {rows.map((r) => (
          <DiffRow key={r.key} status="muted" indent={r.indent} label={r.label} fromDisplay={r.from} toDisplay={r.to} faded />
        ))}
        <p className="mt-2 text-[11px] italic text-slate">{labelText}</p>
      </Shell>
    );
  }

  // ── Pending or applying ────────────────────────────────────────────────────
  const isApplying = phase === "applying-user";
  // Checkboxes appear whenever there's more than one display row (a lone change
  // just applies or doesn't). add_ad_set always expands to 2+ rows.
  const selectableRows = pendingRows.length > 1;

  function toggleRow(key) {
    setChecked((prev) => ({ ...prev, [key]: !prev[key] }));
  }
  function toggleBlot(ci) {
    setUseBlot((prev) => prev.map((v, i) => (i === ci ? !v : v)));
  }
  function toggleRethink(i) {
    setRethinkChecked((prev) => ({ ...prev, [i]: !prev[i] }));
  }

  // The checked, applyable follow-ons translated to change entries. Appended to
  // the user's changes on Apply so they land through the same PATCH path.
  function resolveRethinkChanges() {
    return rethinkSuggestions
      .map((s, i) => (s.apply && rethinkChecked[i] ? s.apply : null))
      .filter(Boolean);
  }

  // Resolve a field change to the value that applies (Blot's if the user swapped).
  function resolveField(c, ci) {
    const blotVal = blotValueByField[c.field];
    if (useBlot[ci] && blotVal !== undefined) return { ...c, new_value: blotVal };
    return c;
  }

  // Build the changes to apply from the checked rows. For add_ad_set, keep only the
  // ads whose rows are checked; skip the whole change if the ad-set row is unchecked.
  function resolveAppliedChanges() {
    const out = [];
    proposedChanges.forEach((c, ci) => {
      const setKey = `c${ci}`;
      const rowOn = !selectableRows || checked[setKey];
      if (c.field === "add_ad_set") {
        if (!rowOn) return;
        const ads = Array.isArray(c.new_value?.ads) ? c.new_value.ads : [];
        const keptAds = selectableRows ? ads.filter((_, ai) => checked[`c${ci}-a${ai}`]) : ads;
        out.push({ ...c, new_value: { ...c.new_value, ads: keptAds } });
      } else {
        if (!rowOn) return;
        out.push(resolveField(c, ci));
      }
    });
    return out;
  }

  // Invalid: an ad set is checked but every one of its ads is unchecked. An ad set
  // with zero ads is meaningless — block Apply with a hint instead of shipping it.
  const adSetInvalid =
    selectableRows &&
    proposedChanges.some(
      (c, ci) =>
        c.field === "add_ad_set" &&
        checked[`c${ci}`] &&
        Array.isArray(c.new_value?.ads) &&
        c.new_value.ads.length > 0 &&
        !c.new_value.ads.some((_, ai) => checked[`c${ci}-a${ai}`])
    );

  const resolvedChanges = resolveAppliedChanges();
  const anyUnchecked = selectableRows && pendingRows.some((r) => !checked[r.key]);
  const applyDisabled =
    isApplying || !!guardrailViolation || !messageIdReady || resolvedChanges.length === 0 || adSetInvalid;

  async function handleApply() {
    if (applyDisabled) return;
    const userChanges = resolveAppliedChanges();
    if (userChanges.length === 0) return;
    // Bundle the checked "Blot also recommends" follow-ons so they apply through
    // the same PATCH. Rows animate/persist on the user's own changes; the
    // recommendations ride along in the payload.
    const changesToSend = [...userChanges, ...resolveRethinkChanges()];
    // Disable the plan's Launch button for the whole apply so the user can't push
    // a half-updated plan to Meta mid-edit. Cleared in finally, always.
    const applyingPlanId = payload.plan_id || null;
    emitPlanApply(applyingPlanId, true);
    try {
      setActiveChanges(userChanges);
      setPhase("applying-user");
      setErrorMessage(null);
      requestSettledRef.current = false;

      const applyRows = buildDisplayRows(userChanges, payload, money);
      setRowStatuses(applyRows.map((_, i) => (i === 0 ? "spinning" : "pending")));

      const applyPromise = (async () => {
        try {
          await onApply(changesToSend, { useBlotVersion: false });
          requestSettledRef.current = true;
          return { ok: true };
        } catch (err) {
          requestSettledRef.current = true;
          return { ok: false, error: err?.message || "Failed to apply changes" };
        }
      })();

      // Sequential row animation — pause on the last row until the request settles
      // so the card never claims completion early.
      const ROW_DURATION_MS = 400;
      for (let i = 0; i < applyRows.length; i++) {
        await sleep(ROW_DURATION_MS);
        if (!mountedRef.current) return;
        const isLastRow = i === applyRows.length - 1;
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
          await onPersistStatus({ status: "applied", appliedChanges: userChanges });
        } catch (_) {
          // non-fatal
        }
      }
    } finally {
      emitPlanApply(applyingPlanId, false);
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
    const rows = buildDisplayRows(activeChanges, payload, money);
    return (
      <Shell summary={summary} tone={tone}>
        {rows.map((r) => (
          <DiffRow key={r.key} status="done" indent={r.indent} label={r.label} fromDisplay={r.from} toDisplay={r.to} />
        ))}
      </Shell>
    );
  }

  // ── Active state: pending or applying ──────────────────────────────────────
  const rows = isApplying ? buildDisplayRows(activeChanges, payload, money) : pendingRows;
  return (
    <Shell summary={summary} tone={tone}>
      {rows.map((r, i) => {
        const parentChecked = r.kind === "ad" ? checked[`c${r.changeIndex}`] !== false : true;
        const rowChecked = checked[r.key] !== false && parentChecked;
        const hasBlot = !isApplying && r.kind === "field" && !!r.blotSuggestion;
        const rowUsesBlot = hasBlot && useBlot[r.changeIndex];
        const activeTo = rowUsesBlot ? r.blotSuggestion : r.to;
        const swapLabel = hasBlot
          ? rowUsesBlot
            ? `use your ${r.to}`
            : `use Blot's ${r.blotSuggestion}`
          : null;
        return (
          <DiffRow
            key={r.key}
            status={isApplying ? rowStatuses[i] || "pending" : "pending"}
            indent={r.indent}
            label={r.label}
            fromDisplay={r.from}
            toDisplay={isApplying ? r.to : activeTo}
            selectable={!isApplying && selectableRows}
            included={rowChecked}
            disabledToggle={r.kind === "ad" && !parentChecked}
            onToggle={() => toggleRow(r.key)}
            usingBlot={rowUsesBlot}
            swapLabel={swapLabel}
            onToggleBlot={hasBlot ? () => toggleBlot(r.changeIndex) : null}
          />
        );
      })}

      {/* Guardrail message stays its own line — it's a hard blocker (disables
          Apply), not just something to know. */}
      {guardrailViolation && (
        <p className="mt-2 text-[11px] text-apricot-deep">{guardrailViolation.message}</p>
      )}

      {/* One consolidated "what you need to know" block + any applyable extras.
          Reasoning folds into the notes, and is skipped when a guardrail message
          is already carrying the point. */}
      <CascadeWarning
        reasoning={!isApplying && !guardrailViolation ? evaluation.reasoning : null}
        cascadedChanges={!isApplying ? evaluation.cascadedChanges : null}
        requiresMetaRecreation={evaluation.requiresMetaRecreation}
        suggestions={!isApplying ? rethinkSuggestions : null}
        warnings={!isApplying ? payload.rethink?.warnings : null}
        rethinkChecked={rethinkChecked}
        onToggleRethink={!isApplying ? toggleRethink : null}
        tone={tone}
      />

      {adSetInvalid && !isApplying && (
        <p className="mt-2 text-[11px] text-apricot-deep">An ad set needs at least one ad — keep one checked.</p>
      )}
      {errorMessage && <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>}

      <div className="mt-3 flex items-center justify-end gap-2">
        {!messageIdReady && !isApplying && (
          <span className="mr-auto text-[10px] text-slate italic">saving</span>
        )}
        <Button
          variant="secondary"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleApply}
          disabled={applyDisabled}
          loading={phase === "applying-user"}
        >
          {anyUnchecked ? "Apply selected" : "Apply"}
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
 * Flatten changes into display rows. An add_ad_set change becomes an ad-set row
 * plus one indented row per ad; every other change is a single row. Keys are
 * stable (`c<changeIndex>` for the change/set, `c<i>-a<j>` for its ads) so the
 * per-row checkbox state survives re-renders.
 */
function buildDisplayRows(changes, payload, money) {
  const rows = [];
  (changes || []).forEach((c, ci) => {
    const d = renderChangeDisplay(c, payload, money);
    if (c.field === "add_ad_set") {
      rows.push({ key: `c${ci}`, changeIndex: ci, kind: "adset", label: d.label, from: d.from, to: d.to });
      const ads = Array.isArray(c.new_value?.ads) ? c.new_value.ads : [];
      ads.forEach((ad, ai) => {
        rows.push({
          key: `c${ci}-a${ai}`,
          changeIndex: ci,
          adIndex: ai,
          kind: "ad",
          indent: true,
          label: `Ad ${ai + 1}`,
          from: "",
          to: adRowText(ad),
        });
      });
    } else {
      rows.push({
        key: `c${ci}`,
        changeIndex: ci,
        kind: "field",
        label: d.label,
        from: d.from,
        to: d.to,
        blotSuggestion: d.blotSuggestion,
      });
    }
  });
  return rows;
}

/** One ad row's text — its angle plus how it'll be made. */
function adRowText(ad) {
  const angle = typeof ad?.angle === "string" ? ad.angle.trim() : "";
  const src = ad?.seed_asset_id ? "from your image" : "Blot generates";
  return angle ? `${angle} · ${src}` : src;
}

/**
 * Single shell — a defined paper surface with a plum (or apricot) left accent,
 * a small header label, and the one-line summary of what's changing.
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

function renderChangeDisplay(change, payload, money) {
  const isAdSet = change.ad_set_index != null;
  const baseLabel = humanLabel(change.field);
  const label = isAdSet ? `Ad set ${change.ad_set_index + 1} · ${baseLabel}` : baseLabel;
  const planSnapshot = payload?.plan_snapshot || payload?.planSnapshot || null;
  const evaluation = payload?.evaluation || {};
  const recommendation = evaluation.recommendation;

  // Per-ad-set edits have no plan_snapshot "from" (the snapshot only carries
  // plan-level fields), so show just the new value.
  const from = isAdSet ? "" : planSnapshot ? formatValue(change.field, getNested(planSnapshot, change.field), money) : "";
  const to = formatValue(change.field, change.new_value, money);

  let blotSuggestion = null;
  if (recommendation?.changes) {
    const subst = recommendation.changes.find((rc) => rc.field === change.field && rc.isBlotSubstitution);
    if (subst) blotSuggestion = formatValue(change.field, subst.value, money);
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
  price_cents: "unit price",
  aov_cents: "average order value",
  region: "region",
  optimization_event: "optimization event",
  test_angles: "creative angles",
  test_ads: "ads tested",
  add_ad_set: "new ad set",
  set_ad_set_count: "ad sets",
  budget_control: "budget control",
  bid_strategy: "bid strategy",
  lead_conversion_location: "lead destination",
  spend_cap_cents: "spend cap",
  adset_optimization_event: "optimization event",
  adset_budget: "budget",
  adset_audience: "audience",
  adset_interests: "interests",
  adset_geo: "region",
  adset_destination: "destination",
  adset_placements: "placements",
  adset_languages: "languages",
  adset_attribution: "attribution window",
  adset_dayparting: "ad schedule",
  adset_custom_audiences: "custom audiences",
  adset_name: "name",
};

function humanLabel(field) {
  return FIELD_LABELS[field] || field.replace(/_/g, " ");
}

function formatValue(field, value, money) {
  // Structural add — new_value is an object; render it as a phrase, and show
  // "—" on the from side (there was no such set before).
  if (field === "add_ad_set") {
    if (value == null) return "—";
    const role = (value && value.role) || "prospecting";
    return `New ${role} ad set`;
  }
  // Per-ad-set values (varied shapes) — a short readable summary.
  if (field === "adset_budget") return value != null ? `${money(value, { precision: "whole" })}/day` : "(unset)";
  if (field === "adset_optimization_event") return String(value).replace(/_/g, " ").toLowerCase();
  if (field === "adset_interests")
    return Array.isArray(value) ? `${value.length} interest${value.length === 1 ? "" : "s"}` : "updated";
  if (field === "adset_destination" || field === "lead_conversion_location")
    return value === "WEBSITE" ? "website form" : value === "INSTANT_FORM" ? "in-ad form" : String(value);
  if (field === "adset_geo") return value?.country || "updated";
  if (field === "adset_name") return String(value);
  if (field === "spend_cap_cents") return value ? money(value, { precision: "whole" }) : "no cap";
  if (typeof field === "string" && field.startsWith("adset_")) return "updated";
  if (value == null || value === "") return "(unset)";
  if (field === "budget_cents" || field === "success_metrics.target_cpa_cents" || field === "aov_cents") {
    return money(value, { precision: "whole" });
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
