"use client";

/**
 * The angles being tested, and who each one is aimed at.
 *
 * ⚠️ THE BUYER REASON IS THE POINT, NOT THE HOOK. A list of hooks is a list of
 * sentences. The reason someone buys is the actual hypothesis under each ad, and it is
 * the thing the owner is best placed to tell us we have wrong. It is already written
 * on every angle and rendered nowhere.
 */
export default function AnglesTested({ angles }) {
  if (!angles?.length) return null;
  return (
    <ol className="space-y-6">
      {angles.map((a, i) => (
        <li key={a.label} className="grid grid-cols-[1.5rem_1fr] gap-3">
          <span className="font-mono text-[12px] tabular-nums text-slate pt-[3px]">{i + 1}.</span>
          <div className="min-w-0">
            <p className="text-[15px] font-medium leading-snug text-ink">{a.label}</p>
            {a.hook && (
              <p className="mt-1.5 max-w-[54ch] text-[13.5px] italic leading-relaxed text-ink/85">
                “{a.hook}”
              </p>
            )}
            {a.buyerReason && (
              <p className="mt-1.5 max-w-[58ch] text-[12.5px] leading-relaxed text-slate">
                Why they buy: {a.buyerReason}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Who the ads are written for, said as a person in a situation. */
export function Audience({ audience }) {
  if (!audience?.plain) return null;
  return (
    <p className="max-w-[58ch] text-[15px] leading-snug text-ink">
      {cap(audience.plain)}.
    </p>
  );
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
