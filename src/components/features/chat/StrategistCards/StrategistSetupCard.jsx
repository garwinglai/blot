"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  SwatchIcon,
  MapPinIcon,
  SignalIcon,
  UserGroupIcon,
  MegaphoneIcon,
  ChevronRightIcon,
  InformationCircleIcon,
  CubeIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useLiveSetupRows } from "./useLiveSetupRows";

const ICONS = {
  product: CubeIcon,
  brand: SwatchIcon,
  meta_connection: MegaphoneIcon,
  region: MapPinIcon,
  pixel: SignalIcon,
  audience: UserGroupIcon,
};

const HELP = {
  product: {
    title: "Product",
    body: "The product this campaign promotes. Blot uses its price, margin, and AOV to size the budget against real economics, and its description to guide creative.",
  },
  brand: {
    title: "Brand",
    body: "Your industry, voice, and customer description. Blot uses this to pick angles, hooks, and ad copy that sound like you — not generic AI slop.",
  },
  meta_connection: {
    title: "Meta Ads account",
    body: "The ad account Blot launches campaigns into. Required to publish ads, pull performance, and build custom audiences.",
  },
  region: {
    title: "Default region",
    body: "Where new campaigns target by default. Tighter regions cost more per impression but usually convert better — Blot starts here and adjusts as data comes in.",
  },
  pixel: {
    title: "Meta Pixel",
    body: "Tracks who buys after clicking an ad. With a pixel, Blot optimizes for purchases instead of clicks and can retarget visitors who didn't buy.",
  },
  audience: {
    title: "Customer list",
    body: "Powers three things: excludes existing buyers from cold campaigns, seeds a lookalike of similar people, and feeds retention ads to past customers.",
  },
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
        const hintNode = <RowHint help={HELP[row.key]} />;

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
              {hintNode}
            </div>
          );
        }

        return (
          <button
            key={row.key}
            type="button"
            onClick={() => openPanel(row.panel, row.panelData || null)}
            className={`group ${sharedRowClass} hover:bg-coal/[0.03] focus:bg-coal/[0.04] focus:outline-none transition-colors`}
          >
            {iconNode}
            {labelNode}
            {valueNode}
            {hintNode}
            <ChevronRightIcon className="w-3.5 h-3.5 text-slate/30 group-hover:text-ink/60 shrink-0 transition-colors" />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Per-row info hint. Hover or tap reveals a glass-panel popover
 * explaining what the field is and how Blot uses it during planning.
 *
 * Rendered via portal to document.body so it escapes the card's
 * `overflow-hidden` (which clips children at the rounded corners).
 * Position is computed from the icon's bounding rect on each open;
 * we don't track scroll/resize because the popover lifetime is short
 * (open → read → mouse-leave) and recomputing wouldn't change the
 * reading experience.
 *
 * Click on the icon is swallowed so it never triggers the parent
 * row's open-panel action.
 */
function RowHint({ help }) {
  const iconRef = useRef(null);
  const [position, setPosition] = useState(null);

  const open = useCallback(() => {
    const rect = iconRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Anchor the popover ABOVE the icon (8px gap) and right-aligned to
    // its right edge so it stays inside the viewport. `fixed` means
    // bottom/right are viewport offsets. Bottom = distance from
    // viewport bottom to the popover's bottom edge; computing it as
    // (innerHeight - rect.top + gap) places the popover's bottom 8px
    // above the icon's top edge regardless of popover height.
    const gap = 8;
    setPosition({
      bottom: window.innerHeight - rect.top + gap,
      right: window.innerWidth - rect.right,
    });
  }, []);

  const close = useCallback(() => setPosition(null), []);

  if (!help) return null;

  return (
    <>
      <span
        ref={iconRef}
        className="inline-flex items-center shrink-0 text-slate/35 hover:text-ink/70 transition-colors"
        onMouseEnter={open}
        onMouseLeave={close}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          position ? close() : open();
        }}
      >
        <InformationCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="sr-only">{help.title} — about this field</span>
      </span>
      {position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            className="fixed z-[100] w-64 pointer-events-none"
            style={{ bottom: position.bottom, right: position.right }}
          >
            <div className="bg-paper/85 backdrop-blur-md border border-slate/20 shadow-lg rounded-xl px-3.5 py-2.5">
              <p className="text-[12px] font-semibold text-ink mb-0.5">
                {help.title}
              </p>
              <p className="text-[12px] leading-snug text-ink/70">
                {help.body}
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
