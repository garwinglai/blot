"use client";

import { offerGrid } from "@/lib/ads/research/angleMatrix";

/**
 * What each rival puts on the table, and what nobody does.
 *
 * Empty rows are the point. A category where nobody states a deal is a finding,
 * so rows with no offers still render.
 *
 * A dot is a fact and a ring is the absence of one. A blank cell would read as
 * missing data rather than a rival who does not do it.
 *
 * With a single advertiser the closing line names that rival, since one column
 * is not a set.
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
