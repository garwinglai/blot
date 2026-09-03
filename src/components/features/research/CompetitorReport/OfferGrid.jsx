"use client";

import { offerGrid } from "@/lib/ads/research/angleMatrix";

/**
 * What each rival puts on the table, and what nobody does.
 *
 * ⚠️ THE EMPTY ROWS ARE THE POINT, AND THE OLD SECTION HID THEM. It listed the
 * offers advertisers had written and dropped anyone who had written none, so a
 * category where NOBODY states a deal rendered as nothing at all. Measured on a
 * live three-rival set: 21 ads, zero offers, all three claiming licensed and
 * insured. The strongest finding in the run was invisible.
 *
 * ⚠️ A DOT IS A FACT AND A RING IS THE ABSENCE OF ONE. Both are drawn, because
 * a blank cell reads as missing data rather than as a rival who does not do it.
 *
 * ⚠️ AND ONE COLUMN IS NOT A SET. The closing line generalizes across rivals, so
 * with a single advertiser it said "those rows are empty across the whole set"
 * about one company. The grid still earns its place there — it is what that one
 * rival offers — but the sentence has to name whose gaps these are.
 */
export default function OfferGrid({ brands = [] }) {
  const grid = offerGrid(brands);
  if (!grid) return null;

  return (
    <section id="research-offers" className="scroll-mt-4 border-t border-silver/20 pt-7">
      <header className="mb-4">
        <h3 className="text-[15px] font-semibold leading-tight text-ink">
          What they put on the table
        </h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-slate">
          Read from ad copy only, across {grid.tagged} ads. A deal that lives on the landing page
          does not appear here.
        </p>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[26rem] border-collapse">
          <thead>
            <tr>
              <th className="w-[40%]" />
              {grid.brands.map((name) => (
                <th
                  key={name}
                  className="truncate pb-3 text-center align-bottom font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-slate"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row) => (
              <tr key={row.key} className={row.count === 0 ? "bg-card" : undefined}>
                <th
                  scope="row"
                  className={`whitespace-nowrap border-t border-silver/20 py-3 pr-4 text-left text-[13.5px] font-normal ${
                    row.count === 0 ? "text-slate" : "text-ink"
                  }`}
                >
                  {row.label}
                </th>
                {row.cells.map((on, i) => (
                  <td key={grid.brands[i]} className="border-t border-silver/20 text-center">
                    {on ? (
                      <span className="inline-block h-[11px] w-[11px] rounded-full bg-plum align-middle" />
                    ) : (
                      <span className="inline-block h-[11px] w-[11px] rounded-full border border-silver/60 align-middle" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {grid.empty.length > 0 && (
        <p className="mt-5 max-w-[58ch] text-[13.5px] leading-relaxed text-ink">
          <span className="font-medium">
            {grid.rivals > 1 ? "Nobody here offers " : `${grid.brands[0]} does not offer `}
            {grid.empty.length === 1
              ? grid.empty[0].toLowerCase()
              : `${grid.empty.slice(0, -1).join(", ").toLowerCase()} or ${grid.empty[grid.empty.length - 1].toLowerCase()}`}.
          </span>{" "}
          {grid.rivals > 1
            ? "Those rows are empty across the whole set, so anything you put there is the only one on screen."
            : "That is one advertiser's choices, not the category's. Only a wider set can tell you whether these rows are an opening."}
        </p>
      )}
    </section>
  );
}
