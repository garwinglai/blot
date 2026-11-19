"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { relativeTime } from "@/lib/utils/dateFormat";
import { AskBlotButton, BlotMark } from "./reportMoveParts";

/**
 * The one layout every Recommendations card uses: a mark and the title on top with the date on
 * its right, the why under the title, and one footer row with the card's buttons on the left
 * and Ask Blot on the right.
 *
 * ⚠️ ONE FRAME, FILLED DIFFERENTLY. Each card type used to lay itself out: the buttons sat
 * beside the text on one card and under it on the next, the date floated centered or right, and
 * a question's answer box pushed "Not now" onto a line of its own (owner, 2026-11-19). Every
 * card now fills the same four slots, so the owner learns the shape once and reads only what
 * differs. Everything after the mark sits in the title's column, so the left edges line up.
 */
export default function MoveCardFrame({ mark, title, muted = false, at = null, children, actions = null, resolved = null, onAskBlot, error = null }) {
  return (
    <div className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-x-3">
      <div className="pt-px">{mark}</div>
      <div className="flex items-baseline justify-between gap-3">
        <p className={`text-[13.5px] font-semibold leading-snug ${muted ? "text-ink/70" : "text-ink"}`}>{title}</p>
        {at && <span className="shrink-0 text-[11px] text-slate">{relativeTime(at)}</span>}
      </div>
      <div className="col-start-2">
        {children && <div className="mt-1.5 flex flex-col gap-2 text-[12.5px] leading-relaxed text-ink/65">{children}</div>}
        {error && <p className="mt-2 text-[11.5px] text-apricot-deep">{error}</p>}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-2">
          {resolved ? <ResolvedStatus {...resolved} /> : actions}
          {onAskBlot && <AskBlotButton onClick={onAskBlot} className="ml-auto" />}
        </div>
      </div>
    </div>
  );
}

const RESOLVED = {
  done: { text: "Done by you", color: "text-sage-deep" },
  cleared: { text: "Cleared by", color: "text-slate", brand: true },
  dismissed: { text: "Dismissed", color: "text-apricot-deep" },
};

/** Where an open card's buttons go, a resolved card says what happened and when. */
function ResolvedStatus({ state, at }) {
  const s = RESOLVED[state] || RESOLVED.done;
  return (
    <span className={`text-[12px] font-medium ${s.color}`}>
      {s.text}
      {s.brand && <> <BlotMark /></>}
      {at && <span className="font-normal text-slate"> · {relativeTime(at)}</span>}
    </span>
  );
}

/** The card's one main button. Same size and color on every card, whatever it says. */
export function PrimaryButton({ children, onClick, disabled = false, arrow = false, type = "button", form }) {
  return (
    <button
      type={type}
      form={form}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-plum px-3 text-[12.5px] font-medium text-paper transition-colors hover:bg-plum/90 disabled:opacity-50"
    >
      {children}
      {arrow && <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />}
    </button>
  );
}

/** The quiet second choice ("Not now"), sized to sit level with the main button. */
export function QuietButton({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-8 items-center rounded-lg px-2.5 text-[12.5px] font-medium text-slate transition-colors hover:bg-slate/[0.06] hover:text-ink">
      {children}
    </button>
  );
}
