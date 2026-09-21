"use client";

import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { gateLabel } from "./gateLabels";
import GateCta from "./GateCta";

/**
 * One launch check, as a row inside the checks card.
 *
 * Same shape as PlanContextRow (marker · label column · value · action), so
 * Review reads as the same surface as Plan and Setup rather than a page of its
 * own. A passing check is ONE line: the noun and the fact. Seven of those scan
 * in a glance, which seven title-plus-sentence cards never did.
 *
 * ⚠️ A passing row shows `value` (the short fact) and a failing row shows
 * `title` + `detail` (the sentence that says what to do). Falling back to
 * `detail` keeps any check that has no `value` yet rendering correctly.
 *
 * ⚠️ `locked` (the plan is already pushed) strips every action, and it must be
 * enforced here. Callers spread the raw gate object (`<GateRow {...gate} />`),
 * which carries its own `cta` from the checks API, so a caller that passes no
 * cta still renders the API's.
 */
export default function GateRow({
  id = null,
  label = null,
  title,
  detail,
  value = null,
  ok,
  cta = null,
  action = null,
  locked = false,
  children = null,
}) {
  const rowAction = locked ? null : action;
  const rowCta = locked ? null : cta;
  const settled = ok ? value || detail : null;

  return (
    <div className="border-b border-slate/10 px-4 py-2.5 last:border-b-0">
      <div className="flex items-start gap-3">
        <Icon ok={ok} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 @min-[440px]:flex-row @min-[440px]:items-baseline @min-[440px]:gap-3">
          <div className="shrink-0 text-[12px] uppercase leading-tight tracking-wide text-slate @min-[440px]:w-40">
            {label || gateLabel(id, title)}
          </div>
          <div className="min-w-0 flex-1">
            {ok ? (
              settled && <p className="text-[13px] leading-relaxed text-ink">{settled}</p>
            ) : (
              <>
                <p className="text-[13px] font-medium leading-snug text-ink">{title}</p>
                {detail && <p className="mt-0.5 text-[12px] leading-snug text-slate">{detail}</p>}
              </>
            )}
          </div>
        </div>
        {rowAction && <div className="shrink-0 self-center">{rowAction}</div>}
        {rowCta && !ok && <GateCta cta={rowCta} />}
      </div>
      {/* Inline controls (the conversion-event picker) get the full row width
          rather than the value column, which the label leaves too narrow. */}
      {children && <div className="mt-2 pl-7">{children}</div>}
    </div>
  );
}

function Icon({ ok }) {
  return (
    <span className="mt-0.5 shrink-0" aria-hidden="true">
      {ok ? (
        <CheckCircleIcon className="h-4 w-4 text-plum" />
      ) : (
        <span className="block h-4 w-4 rounded-full border-2 border-slate/35" />
      )}
    </span>
  );
}
