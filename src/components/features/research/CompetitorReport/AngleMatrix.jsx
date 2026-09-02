"use client";

import { angleMatrix, angleSplit, hookMix, offerTable } from "@/lib/ads/research/angleMatrix";
import { runLength } from "@/lib/ads/research/competitorStats";

/**
 * What the category sells on, who runs what, and what the copy offers.
 *
 * ⚠️ THIS IS THE FINDING THE OWNER CAME FOR. Everything above it is a wall of
 * competitor ads they could have scrolled themselves in the Ad Library. This is
 * the afternoon of tagging they did not have time to do: four of five rivals
 * lead on price, one is alone on durability, and every stated offer in one
 * table.
 *
 * ⚠️ EVERY NUMBER HERE IS A COUNT OF THE ADS PRINTED ON THE SAME PAGE. Nothing
 * is scored, weighted or estimated, because Meta publishes no spend, impressions
 * or click-through and an "angle strength" would be invented. The reader can
 * check any row against the cards above it, which is the only reason to believe
 * any of it.
 *
 * ⚠️ IT RENDERS NOTHING FOR AN UNTAGGED RUN. Every run stored before angle
 * tagging existed has ads with no labels, and an empty matrix under a confident
 * heading is worse than no section.
 */
export default function AngleMatrix({ brands }) {
  const matrix = angleMatrix(brands);
  if (matrix.length < 2) return null;

  const { crowded, lonely } = angleSplit(matrix, brands.length);
  const offers = offerTable(brands);
  const hooks = hookMix(brands);
  const maxAds = Math.max(...matrix.map((a) => a.ads));

  return (
    <section id="research-angles" className="scroll-mt-4 space-y-6 border-t border-silver/20 pt-7">
      <header>
        <h3 className="text-[15px] font-semibold leading-tight text-ink">
          What this category sells on
        </h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-slate">
          Every ad above, tagged by the claim it leads with. Counts, not scores.
        </p>
      </header>

      <ul className="space-y-2.5">
        {matrix.map((a) => (
          <li key={a.key}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[13px] text-ink">{a.name}</span>
              <span className="shrink-0 text-[11.5px] tabular-nums text-slate">
                {a.brands.length} of {brands.length} rivals
                {a.longestDays != null && ` · longest ${runLength(a.longestDays)}`}
              </span>
            </div>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-silver/15">
              <span className="bg-plum" style={{ width: `${(a.ads / maxAds) * 100}%` }} />
            </div>
            {/* Naming the brands is what lets the reader scroll up and check. */}
            <p className="mt-1 truncate text-[11.5px] text-slate">{a.brands.join(", ")}</p>
          </li>
        ))}
      </ul>

      {(crowded.length > 0 || lonely.length > 0) && (
        <div className="grid grid-cols-1 gap-4 @[34rem]:grid-cols-2">
          {crowded.length > 0 && (
            <Finding
              title="Crowded"
              detail="Most of the set already leads here, so you would be bidding against them on the same claim."
              angles={crowded}
            />
          )}
          {/* ⚠️ "ONE RIVAL IS ALONE HERE", NOT "THIS IS YOUR OPENING". An angle
              nobody runs cannot be counted, only guessed at, and calling a gap an
              opportunity is a claim the ads do not support — it may be untried,
              or it may have been tried and killed. The count is ours; the verdict
              is the owner's. */}
          {lonely.length > 0 && (
            <Finding
              title="Only one rival"
              detail="Untested by the rest of the set. That can mean an opening or a dead end, and these ads cannot tell you which."
              angles={lonely}
            />
          )}
        </div>
      )}

      {hooks.length > 1 && (
        <div>
          <h4 className="text-[13px] font-medium text-ink">How they open</h4>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate">
            {hooks.map((h) => `${h.name} (${h.ads})`).join(", ")}
          </p>
        </div>
      )}

      {offers.length > 0 && (
        <div>
          <h4 className="text-[13px] font-medium text-ink">Offers in their copy</h4>
          {/* ⚠️ ONLY WHAT THE COPY ACTUALLY SAYS. A missing row means the ads
              stated no deal, not that the brand has none — their site may well
              carry one this table cannot see. */}
          <dl className="mt-2 space-y-1.5">
            {offers.map((row) => (
              <div key={row.page_name} className="flex gap-3 text-[12.5px] leading-relaxed">
                <dt className="w-32 shrink-0 truncate text-slate">{row.page_name}</dt>
                <dd className="min-w-0 flex-1 text-ink">{row.offers.join(" · ")}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

function Finding({ title, detail, angles }) {
  return (
    <div className="rounded-xl border border-silver/25 bg-card p-4">
      <h4 className="text-[13px] font-medium text-ink">{title}</h4>
      <p className="mt-1 text-[12px] leading-relaxed text-slate">{detail}</p>
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink">
        {angles.map((a) => a.name).join(", ")}
      </p>
    </div>
  );
}
