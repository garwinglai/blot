"use client";

import { useState, useRef, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import DiffRow from "./DiffRow";
import CascadeWarning from "./CascadeWarning";
import { eventLabel, fieldLabel } from "./labels";
import { useMoney } from "@/contexts/CurrencyContext";

// Cross-tree signal: the plan's "Launch to Meta" button lives in the campaign
// detail page — a SIBLING React tree to the chat, with no shared state. So the
// instant an edit starts applying we fire a window event (scoped by planId) that
// the launch button listens for and disables itself against, and clear it when the
// apply settles.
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
      <Shell summary={summary} tone={tone} after={<Status text="Applied" />}>
        {rows.map((r) => (
          <DiffRow key={r.key} status="done" indent={r.indent} label={r.label} fromDisplay={r.from} toDisplay={r.to} />
        ))}
      </Shell>
    );
  }

  // ── Render: kept-as-is or stale (final no-op) ──────────────────────────────
  if (isFinalNoOp || isPersistedDone) {
    const labelText = appliedStatus === "kept_as_is" ? "Kept as is" : "No change made";
    const rows = buildDisplayRows(proposedChanges, payload, money);
    return (
      <Shell summary={summary} tone={tone} after={<Status text={labelText} muted />}>
        {rows.map((r) => (
          <DiffRow key={r.key} status="muted" indent={r.indent} label={r.label} fromDisplay={r.from} toDisplay={r.to} faded />
        ))}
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
      // Recommendations ride in the same apply, so they are shown and recorded with the rest:
      // live 2026-09-28 a checked "optimize for sign-ups" applied, and the finished card
      // listed only the budget, so nothing ever told the owner it changed.
      setActiveChanges(changesToSend);
      setPhase("applying-user");
      setErrorMessage(null);
      requestSettledRef.current = false;

      const applyRows = buildDisplayRows(changesToSend, payload, money);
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
          await onPersistStatus({ status: "applied", appliedChanges: changesToSend });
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
      <Shell summary={summary} tone={tone} after={<Status text="Applied" />}>
        {rows.map((r) => (
          <DiffRow key={r.key} status="done" indent={r.indent} label={r.label} fromDisplay={r.from} toDisplay={r.to} />
        ))}
      </Shell>
    );
  }

  // ── Active state: pending or applying ──────────────────────────────────────
  const rows = isApplying ? buildDisplayRows(activeChanges, payload, money) : pendingRows;
  // Blot's applyable recommendations, as rows the owner can see and drop, checked by default.
  const recommendationRows = isApplying ? [] : rethinkSuggestions
    .map((sg, i) => ({ sg, i }))
    .filter(({ sg }) => !!sg.apply)
    .map(({ sg, i }) => ({
      key: `r${i}`, index: i, label: fieldLabel(sg.field),
      from: formatValue(sg.field, sg.from, money), to: formatValue(sg.field, sg.to, money), note: sg.reason || null,
    }));
  return (
    <Shell
      summary={summary}
      tone={tone}
      after={(
        <>
          {/* The guardrail is a hard blocker (it disables Apply), so it stays its own line. */}
          {guardrailViolation && <p className="mt-2 text-[12.5px] text-apricot-deep">{guardrailViolation.message}</p>}
          <CascadeWarning
            reasoning={!isApplying && !guardrailViolation ? evaluation.reasoning : null}
            cascadedChanges={!isApplying ? evaluation.cascadedChanges : null}
            requiresMetaRecreation={evaluation.requiresMetaRecreation}
            suggestions={!isApplying ? rethinkSuggestions : null}
            warnings={!isApplying ? payload.rethink?.warnings : null}
            tone={tone}
          />
          {adSetInvalid && !isApplying && (
            <p className="mt-2 text-[12.5px] text-apricot-deep">An ad set needs at least one ad. Keep one checked.</p>
          )}
          {errorMessage && <p className="mt-2 text-[12.5px] text-apricot-deep">{errorMessage}</p>}
          <div className="mt-3 flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={handleApply} disabled={applyDisabled} loading={isApplying}>
              {anyUnchecked ? "Apply selected" : "Apply"}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleKeepAsIs} disabled={isApplying}>
              Keep as is
            </Button>
            {!messageIdReady && !isApplying && <span className="ml-auto text-[12px] text-slate">Saving</span>}
          </div>
        </>
      )}
    >
      {rows.map((r, i) => {
        const parentChecked = r.kind === "ad" ? checked[`c${r.changeIndex}`] !== false : true;
        const rowChecked = checked[r.key] !== false && parentChecked;
        const hasBlot = !isApplying && r.kind === "field" && !!r.blotSuggestion;
        const rowUsesBlot = hasBlot && useBlot[r.changeIndex];
        const activeTo = rowUsesBlot ? r.blotSuggestion : r.to;
        const swapLabel = hasBlot ? (rowUsesBlot ? `Use your ${r.to}` : `Use Blot's ${r.blotSuggestion}`) : null;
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
      {recommendationRows.map((r) => (
        <DiffRow
          key={r.key}
          status="pending"
          label={r.label}
          tag="Recommended"
          fromDisplay={r.from}
          toDisplay={r.to}
          note={r.note}
          selectable
          included={rethinkChecked[r.index] !== false}
          onToggle={() => toggleRethink(r.index)}
        />
      ))}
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
 * The card: the summary as its title, the changes as one list, then whatever comes after
 * (the notes and the buttons, or where it landed). Same plum family as the chat's tabs and
 * working checklist, so it reads as part of the conversation rather than a form dropped in.
 */
function Shell({ children, summary, tone = "plum", after = null }) {
  const surface = tone === "apricot" ? "border-apricot/35 bg-apricot/[0.06]" : "border-plum/20 bg-plum/[0.04]";
  return (
    <div className={`mt-3 rounded-xl border ${surface} px-4 pb-3 pt-3.5`}>
      <p className="text-[14px] font-semibold leading-snug text-ink">{summary || "A change to your plan"}</p>
      <div className="mt-1 divide-y divide-ink/[0.07]">{children}</div>
      {after}
    </div>
  );
}

function Status({ text, muted = false }) {
  return <p className={`mt-1.5 text-[12px] font-medium ${muted ? "text-slate" : "text-plum"}`}>{text}</p>;
}

function renderChangeDisplay(change, payload, money) {
  const isAdSet = change.ad_set_index != null;
  const baseLabel = fieldLabel(change.field);
  const label = isAdSet ? `Ad set ${change.ad_set_index + 1} · ${baseLabel}` : baseLabel;
  const planSnapshot = payload?.plan_snapshot || payload?.planSnapshot || null;
  const evaluation = payload?.evaluation || {};
  const recommendation = evaluation.recommendation;

  // Per-ad-set edits have no plan_snapshot "from" (the snapshot only carries
  // plan-level fields), so show just the new value.
  const period = planSnapshot?.budget_period || "daily";
  const from = isAdSet ? "" : planSnapshot ? formatValue(change.field, getNested(planSnapshot, change.field), money, period) : "";
  const to = formatValue(change.field, change.new_value, money, period);

  let blotSuggestion = null;
  if (recommendation?.changes) {
    const subst = recommendation.changes.find((rc) => rc.field === change.field && rc.isBlotSubstitution);
    if (subst) blotSuggestion = formatValue(change.field, subst.value, money, period);
  }

  return { label, from, to, blotSuggestion };
}

const PERIOD_SUFFIX = { daily: "/day", weekly: "/week", monthly: "/month", lifetime: " total", total: " total" };

function formatValue(field, value, money, period = "daily") {
  // Structural add — new_value is an object; render it as a phrase, and show
  // "—" on the from side (there was no such set before).
  if (field === "add_ad_set") {
    if (value == null) return "—";
    const role = (value && value.role) || "prospecting";
    return `New ${role} ad set`;
  }
  // Per-ad-set values (varied shapes) — a short readable summary.
  if (field === "adset_budget") return value != null ? `${money(value, { precision: "whole" })}/day` : "Not set";
  if (field === "adset_optimization_event") return eventLabel(value);
  if (field === "adset_interests")
    return Array.isArray(value) ? `${value.length} interest${value.length === 1 ? "" : "s"}` : "updated";
  if (field === "adset_destination" || field === "lead_conversion_location")
    return value === "WEBSITE" ? "website form" : value === "INSTANT_FORM" ? "in-ad form" : String(value);
  if (field === "adset_geo") return value?.country || "updated";
  if (field === "adset_name") return String(value);
  if (field === "spend_cap_cents") return value ? money(value, { precision: "whole" }) : "no cap";
  if (typeof field === "string" && field.startsWith("adset_")) return "updated";
  if (value == null || value === "") return "Not set";
  if (field === "budget_cents") return `${money(value, { precision: "whole" })}${PERIOD_SUFFIX[period] || "/day"}`;
  if (field === "success_metrics.target_cpa_cents" || field === "aov_cents") {
    return money(value, { precision: "whole" });
  }
  if (field === "schedule.duration_days") return `${value} days`;
  if (field === "success_metrics.target_roas") return `${Number(value).toFixed(1)}x`;
  if (field === "margin_percent") return `${value}%`;
  if (field === "region") return COUNTRY_LABELS[value] || String(value);
  if (field === "optimization_event") return eventLabel(value);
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
