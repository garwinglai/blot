"use client";

import BlotMark from "@/components/ui/BlotMark/BlotMark";
import { describeWindowShort, zoneLabel } from "@/lib/scheduler/describeSchedule";

/**
 * The left column of the agent modal, drawn as the agent itself: who it is, one status, and what
 * it is set to do. The right column is only what the owner sets, and every row here follows it live.
 *
 * ⚠️ ONE STATUS, THE FOOTER PILL'S WORD AND TONE (`agentState`), so the modal never names a
 * state the pill that opened it does not. The line under it says what starts it, nothing more.
 *
 * ⚠️ THE TIME IS INK, NOT PLUM. Plum is reserved for "this belongs to Blot", and a schedule the
 * owner just picked is theirs. It reads back the WINDOW, because that is what Blot promises.
 *
 * ⚠️ THE APPROVAL LINE STAYS, however short this gets. "An agent that watches my campaign" is the
 * phrase that makes someone wonder whether it also acts on its own.
 */
const TONE = {
  live: "bg-sage/12 text-sage-deep",
  waiting: "bg-apricot/15 text-apricot-deep",
  paused: "bg-apricot/15 text-apricot-deep",
  none: "bg-slate/10 text-slate",
  done: "bg-slate/10 text-slate",
};
const DOT = { live: "bg-sage", waiting: "bg-apricot", paused: "bg-apricot", none: "bg-slate", done: "bg-slate" };

export default function ScheduleSummary({ value, campaignName = null, state, detail = null }) {
  const runs = describeWindowShort(value);
  const sends = [value.notify_in_app && "App", value.notify_email && "Email"].filter(Boolean).join(" and ");

  return (
    <section className="rounded-xl border border-hairline p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-plum/10">
          <BlotMark size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium leading-tight text-ink">{value.name?.trim() || "Auto-agent"}</p>
          <p className="mt-1 text-[12px] leading-tight text-slate">Auto-agent</p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[state.tone]}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT[state.tone]}`} />
          {state.word}
        </span>
      </div>
      {detail && <p className="mt-3 text-[12.5px] leading-relaxed text-slate">{detail}</p>}

      <dl className="mt-5 grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 gap-y-3 border-t border-hairline pt-5 text-[13px]">
        <Row label="Watches" value={campaignName} />
        <Row label="Runs" value={runs ? runs.charAt(0).toUpperCase() + runs.slice(1) : null} />
        <Row label="Time zone" value={zoneLabel(value.timezone)} />
        <Row label="Sends to" value={sends || "Nowhere yet"} />
      </dl>

      <p className="mt-5 border-t border-hairline pt-4 text-[12px] text-slate">
        Never changes anything without your OK.
      </p>
    </section>
  );
}

function Row({ label, value }) {
  return (
    <>
      <dt className="text-slate">{label}</dt>
      <dd className="truncate text-ink">{value || "Not picked yet"}</dd>
    </>
  );
}
