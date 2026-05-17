"use client";

import {
  SwatchIcon,
  MapPinIcon,
  SignalIcon,
  UserGroupIcon,
  MegaphoneIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useLiveSetupRows } from "./useLiveSetupRows";

const ICONS = {
  brand: SwatchIcon,
  meta_connection: MegaphoneIcon,
  region: MapPinIcon,
  pixel: SignalIcon,
  audience: UserGroupIcon,
};

/**
 * Deterministic intro-summary setup card. Surfaces the 4 "facts on file"
 * (brand, region, pixel, audience) as keyboard-focusable rows that open
 * the corresponding panel. Replaces the inline panel-button pills the
 * model used to write into prose. See systemPrompt.js intro-summary
 * directive for the data shape.
 *
 * Skip rule: rows with no value are not rendered. An empty `rows` array
 * returns null so the model's prose carries the turn on its own.
 */
export default function StrategistSetupCard({ rows }) {
  const { openPanel } = useWorkspace();
  // Live rows reflect panel edits in real time. The `rows` prop (from the
  // message metadata snapshot) is the fallback for any row whose live data
  // isn't loaded yet.
  const liveRows = useLiveSetupRows(rows);
  const visible = (liveRows || []).filter((r) => r && r.value);
  if (!visible.length) return null;

  return (
    <div className="my-4 bg-paper border border-slate/15 rounded-xl overflow-hidden">
      <div className="px-4 pt-3 pb-2.5 border-b border-slate/10">
        <p className="text-[13px] font-semibold text-ink">
          What we found
        </p>
        <p className="text-[12px] text-slate/65 mt-0.5">
          Tap a row to adjust before we plan.
        </p>
      </div>
      {visible.map((row, i) => {
        const Icon = ICONS[row.key] || null;
        const isAction = row.mode === "set";
        const isInfo = row.mode === "info";
        const sharedRowClass = [
          "w-full flex items-center gap-3 px-4 h-11 text-left",
          i > 0 ? "border-t border-slate/10" : "",
        ].join(" ");
        const iconNode = Icon ? (
          <Icon className="w-4 h-4 text-slate/55 shrink-0" />
        ) : null;
        const labelNode = (
          <span className="text-[11px] font-medium text-slate/65 uppercase tracking-wide w-[72px] shrink-0">
            {row.label}
          </span>
        );
        const valueClass = [
          "text-sm flex-1 min-w-0 truncate",
          isAction ? "text-plum" : isInfo ? "text-slate/55 italic" : "text-ink",
        ].join(" ");
        const valueNode = <span className={valueClass}>{row.value}</span>;

        // Info rows: non-interactive (no panel to open). Render as a div
        // with muted styling and no chevron. Used for "Connect Meta to add
        // a pixel" — there's nowhere to navigate until Meta itself is
        // connected (the Meta row above carries that CTA).
        if (isInfo) {
          return (
            <div
              key={row.key}
              className={`${sharedRowClass} cursor-default select-none`}
            >
              {iconNode}
              {labelNode}
              {valueNode}
            </div>
          );
        }

        return (
          <button
            key={row.key}
            type="button"
            onClick={() => openPanel(row.panel, row.panelData || null)}
            className={`group ${sharedRowClass} hover:bg-ink/[0.03] focus:bg-ink/[0.04] focus:outline-none transition-colors`}
          >
            {iconNode}
            {labelNode}
            {valueNode}
            <ChevronRightIcon className="w-3.5 h-3.5 text-slate/30 group-hover:text-ink/60 shrink-0 transition-colors" />
          </button>
        );
      })}
    </div>
  );
}
