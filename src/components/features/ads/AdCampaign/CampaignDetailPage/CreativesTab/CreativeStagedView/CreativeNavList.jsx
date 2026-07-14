"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { ChevronDoubleLeftIcon, ChevronDoubleRightIcon } from "@heroicons/react/24/outline";
import { deriveStatus, isCreativeStarted } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { isPrivacyValid } from "../InstantFormEditor/formSpec";

/**
 * Nav for the chat-driven creative editor. Two layouts, switched via the
 * `@container/creative` query declared on CreativesTab — adapts to the
 * PANEL's actual width (it's user-resizable), not the viewport:
 *
 *   - wide panel (≥@md, i.e. ≥448px): vertical column on the left, grouped
 *     by angle label, each ad listed under its angle with a status indicator.
 *   - narrow panel (<@md): horizontal scrollable strip on top, ads inline as
 *     compact chips. Angle grouping is dropped — the ad index + status dot
 *     is enough to identify each at this width, and stacking would eat too
 *     much vertical space.
 *
 * Click an ad → focuses it in the preview pane below (narrow) or to the right
 * (wide). No edits here — chat is the editor; this is read-only navigation.
 *
 * Status indicators per ad:
 *   - empty (◯ outline circle)
 *   - in_progress (◔ partial dot)
 *   - complete (✓ filled check)
 */
export default function CreativeNavList({
  creatives,
  focusedAdIndex,
  onFocus,
  isCollapsed = false,
  onToggleCollapse,
  liveOverlay = null,
  applyOverlay = null,
  generationCompleted = null,
  // When the plan collects leads with an in-ad Instant Form, an ad isn't done
  // until its form has a privacy policy (Meta's one hard requirement). The form
  // is per-ad (its own spec, else the campaign default), so we check each row.
  requiresLeadForm = false,
  planFormSpec = null,
}) {
  const grouped = groupByAngle(creatives);
  const flat = (creatives || []).slice().sort((a, b) => (a.ad_index ?? 0) - (b.ad_index ?? 0));

  // While the batch is generating, status is ORDINAL (by completion count),
  // not content-based — the boxes don't hydrate until each ad lands, so a
  // content read would show every row empty. Mirror the generating pane: rows
  // before the count are done, the count-th is in progress, the rest wait.
  const ordinalStatusFor = (c) => {
    const ord = flat.findIndex((x) => x.ad_index === c.ad_index);
    if (ord < generationCompleted) return "complete";
    if (ord === generationCompleted) return "in_progress";
    return "empty";
  };

  // Compute the live status for an ad. The focused ad has its in-progress
  // form edits merged in via the overlay before re-deriving status, so
  // clearing a required field unchecks the indicator immediately instead
  // of waiting for the 600ms PATCH debounce + SWR revalidate to roundtrip.
  // Other ads use the server-truth status as-is.
  const contentStatusFor = (c) => {
    const overlaid =
      c.ad_index === focusedAdIndex &&
      liveOverlay &&
      applyOverlay &&
      Object.keys(liveOverlay).length > 0
        ? applyOverlay(c, liveOverlay)
        : c;
    // A seeded box carries an angle + landing_url before anything is built
    // into it, which deriveStatus reports as "in_progress". Show those as
    // not-started (empty dot) so the nav reads as a clean menu of angles +
    // ads, not a wall of false in-progress markers.
    if (!isCreativeStarted(overlaid)) return "empty";
    return deriveStatus(overlaid);
  };

  // Layer the Instant Form requirement on top of content status: a fully-written
  // ad still isn't "complete" if its in-ad form is missing a privacy policy. Only
  // downgrades a would-be complete row — an empty/in-progress row stays as-is.
  const withLeadForm = (c, status) => {
    if (status !== "complete" || !requiresLeadForm) return status;
    return isPrivacyValid(c.lead_form_spec || planFormSpec) ? "complete" : "in_progress";
  };

  // During generation, ordinal status wins (content hasn't hydrated); otherwise
  // read the real per-ad content status, then apply the lead-form requirement.
  const liveStatusFor = generationCompleted != null
    ? ordinalStatusFor
    : (c) => withLeadForm(c, contentStatusFor(c));

  // Collapsed wide-layout: render just the expand chevron at the top.
  // The narrow-panel horizontal strip is unaffected by collapse — at
  // narrow widths the nav already lives in a short top strip, so there's
  // nothing to gain from collapsing it.
  if (isCollapsed) {
    return (
      <nav className="h-full overflow-hidden">
        <div className="hidden @md/creative:flex justify-center pt-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
            aria-label="Expand nav"
            title="Expand nav"
          >
            <ChevronDoubleRightIcon className="w-3.5 h-3.5" />
          </button>
        </div>
        {/* Narrow-panel layout still shows the flat strip below the wide-layout
            collapse rail. We never hide the nav at narrow widths because the
            strip is the only way to switch ads when stacked. */}
        <ul className="flex @md/creative:hidden gap-1.5 overflow-x-auto h-full items-center px-2">
          {flat.map((c) => {
            const isFocused = c.ad_index === focusedAdIndex;
            return (
              <li key={c.ad_index} className="shrink-0">
                <button
                  type="button"
                  onClick={() => onFocus?.(c.ad_index)}
                  title={c.angle?.label || `Ad ${c.ad_index + 1}`}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12px] transition-colors ${
                    isFocused ? "bg-plum/10 text-plum" : "text-ink hover:bg-slate/5"
                  }`}
                >
                  <StatusIndicator status={liveStatusFor(c)} />
                  <span>Ad {c.ad_index + 1}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav className="h-full overflow-auto py-3 px-2 @md/creative:pl-0 @md/creative:pr-2">
      {/* Wide-panel layout: vertical, grouped by angle */}
      <div className="hidden @md/creative:block space-y-3">
        {/* Collapse toggle sits at the top, aligned right against the
            border. Clicking hides the nav down to a thin rail. */}
        {onToggleCollapse && (
          <div className="flex justify-end -mb-1">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
              aria-label="Collapse nav"
              title="Collapse nav"
            >
              <ChevronDoubleLeftIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {grouped.map(({ label, items }) => (
          <div key={label}>
            <p className="px-2 mb-1 text-[11px] font-medium text-slate/70">
              {label}
            </p>
            <ul className="space-y-0.5">
              {items.map((c) => {
                const isFocused = c.ad_index === focusedAdIndex;
                return (
                  <li key={c.ad_index}>
                    <button
                      type="button"
                      onClick={() => onFocus?.(c.ad_index)}
                      className={`w-full flex items-center gap-2 pl-4 pr-2 py-1.5 rounded-md text-[12px] text-left transition-colors ${
                        isFocused
                          ? "bg-plum/10 text-plum"
                          : "text-ink hover:bg-slate/5"
                      }`}
                    >
                      <StatusIndicator status={liveStatusFor(c)} />
                      <span className="flex-1 truncate">Ad {c.ad_index + 1}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {/* Narrow-panel layout: horizontal scrollable strip, flat */}
      <ul className="flex @md/creative:hidden gap-1.5 overflow-x-auto h-full items-center">
        {flat.map((c) => {
          const isFocused = c.ad_index === focusedAdIndex;
          return (
            <li key={c.ad_index} className="shrink-0">
              <button
                type="button"
                onClick={() => onFocus?.(c.ad_index)}
                title={c.angle?.label || `Ad ${c.ad_index + 1}`}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12px] transition-colors ${
                  isFocused
                    ? "bg-plum/10 text-plum"
                    : "text-ink hover:bg-slate/5"
                }`}
              >
                <StatusIndicator status={liveStatusFor(c)} />
                <span>Ad {c.ad_index + 1}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function StatusIndicator({ status }) {
  if (status === "complete") {
    return (
      <span className="shrink-0 w-4 h-4 rounded-full bg-emerald-600 flex items-center justify-center">
        <CheckIcon className="w-2.5 h-2.5 text-white" strokeWidth={3} />
      </span>
    );
  }
  if (status === "in_progress") {
    return (
      <span className="shrink-0 w-4 h-4 rounded-full border border-plum/60 bg-plum/10" />
    );
  }
  return (
    <span className="shrink-0 w-4 h-4 rounded-full border border-slate/25" />
  );
}

function groupByAngle(creatives) {
  const groups = new Map();
  for (const c of creatives || []) {
    const label =
      c.angle?.label ||
      c.angle?.framework ||
      "Unassigned";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(c);
  }
  // Keep insertion order: angles appear in the order their first ad was created.
  return Array.from(groups.entries()).map(([label, items]) => ({
    label,
    items: items.sort((a, b) => (a.ad_index ?? 0) - (b.ad_index ?? 0)),
  }));
}
