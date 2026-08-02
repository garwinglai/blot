"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";

/**
 * Label + hint live on one row, regular weight, quiet color.
 *
 * `as` controls the wrapping element. Defaults to `label` because most
 * fields wrap an input/textarea/select where label-click-to-focus is
 * desirable. Pass `as="div"` for fields whose child is a `<button>` —
 * a button inside a label inherits the label's clickable region, which
 * surprises users who click the header row and end up opening modals.
 *
 * `info` (optional): static "what is this" help. Renders a ⓘ beside the
 * label whose text shows on hover/focus — same pattern as PlanContextRow.
 */
export default function FieldShell({
  label,
  hint,
  info,
  saving,
  error,
  as = "label",
  required = false,
  children,
}) {
  const Wrapper = as;

  return (
    <Wrapper className="block">
      <div className="flex items-baseline justify-between gap-3 mb-1.5">
        <span className="text-[13px] text-ink font-medium leading-tight">
          {label}
          {required && (
            <span className="text-apricot ml-0.5" aria-hidden="true">*</span>
          )}
          {info && (
            <Tooltip label={info} className="align-middle ml-1">
              <InformationCircleIcon
                className="w-3.5 h-3.5 text-slate/45 hover:text-slate transition-colors cursor-help"
                tabIndex={0}
                role="img"
                aria-label={`About ${label}`}
              />
            </Tooltip>
          )}
        </span>
        <span className="shrink-0 flex items-baseline gap-2 text-[11px]">
          {saving && <span className="text-[10px] text-slate/45">saving…</span>}
          {error && !saving && <span className="text-[10px] text-red-600">{error}</span>}
          {/*
            Hint accepts either a string (rendered in quiet slate) or a React
            element (rendered as-is so child can own its color — e.g. the
            CharCounter's yellow/red zone signals).
          */}
          {hint && (
            typeof hint === "string"
              ? <span className="text-slate/55">{hint}</span>
              : hint
          )}
        </span>
      </div>
      {children}
    </Wrapper>
  );
}
