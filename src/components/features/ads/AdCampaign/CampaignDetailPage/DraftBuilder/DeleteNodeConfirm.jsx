"use client";

import { Button } from "@/components/ui";
import { deleteCopy } from "./nodeEdit";

/**
 * The delete step: one sentence, then what goes with it.
 *
 * The list is set off by a rule rather than boxed, so it reads as part of the sentence
 * above it ("and its 2 ads" → which ones) instead of as a second card to parse. Back
 * returns to the form, since that is where the owner came from.
 */
export default function DeleteNodeConfirm({ target, busy, error, onConfirm, onBack }) {
  const copy = deleteCopy(target);
  return (
    <>
      <p className="text-[14px] leading-relaxed text-slate">
        This deletes <span className="font-medium text-ink">{target.name}</span>{copy.after}
      </p>
      {copy.inline ? (
        <p className="mt-3 border-l-2 border-silver/60 pl-3 text-[13px] text-ink">{copy.listed.join(" · ")}</p>
      ) : copy.listed.length > 0 && (
        <ul className="mt-3 space-y-1 border-l-2 border-silver/60 pl-3 text-[13px] text-ink">
          {copy.listed.map((item, i) => <li key={`${i}-${item}`} className="truncate">{item}</li>)}
          {copy.more > 0 && <li className="text-slate">+{copy.more} more</li>}
        </ul>
      )}
      {error && <p className="mt-3 text-[13px] text-apricot-deep">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onBack} disabled={busy}>Back</Button>
        <Button variant="danger-solid" onClick={onConfirm} loading={busy}>{copy.confirm}</Button>
      </div>
    </>
  );
}
