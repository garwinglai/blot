"use client";

/**
 * What this report could not see.
 *
 * ⚠️ IT IS HERE BECAUSE THE READER IS EVALUATING WHETHER BLOT CAN THINK. Our
 * avatar is a self-taught operator who has already been sold to by agencies, and
 * the fastest way to lose them is a confident number they can tell is thin. A
 * report that names its own sample size and its own blind spots is making a
 * claim about honesty that the rest of the page can then be trusted on.
 *
 * ⚠️ IT MUST NOT REPEAT A FINDING. This used to restate `sample_limit` in its own
 * words — "1 of 71 advertisers found cleared the bar. A small set, and one
 * strong new entrant would change the counts above" — two sections below the
 * finding that says the same thing. Once sample_limit learned to speak for
 * itself the two disagreed in tone, and a page that says the same fact twice in
 * two voices reads as padding rather than as care. The sample line survives only
 * as the FALLBACK, for a run stored before the finding existed.
 *
 * ⚠️ AND THE DENOMINATOR SPLIT IS A REAL BLIND SPOT THAT NOTHING ELSE STATES.
 * "Counted · 1 of 5" sits beside "Counted · 0 of 27" on the same page, because
 * angles and offers are read off the tagged display slice while dates and
 * formats are counted over the whole stored library. A reader can see the two
 * numbers and has no way to explain them.
 */
export default function ReportLimits({ findings = [], market }) {
  const sample = findings.find((f) => f.kind === "sample_limit");
  const brands = market?.brands ?? 0;
  if (!brands) return null;

  const lines = [
    "Meta publishes no spend, no impressions and no click-through. Nothing here is a performance number.",
    "Ads switched off before today are gone from the Ad Library, so a killed winner looks identical to an idea nobody tried.",
    // Only when no sample_limit finding is carrying it already.
    ...(sample ? [] : [
      `${brands} advertiser${brands === 1 ? "" : "s"} in this set. One strong new entrant would change the counts above.`,
    ]),
    "Angles and offers are read from the ads shown here. Dates and formats are counted over every ad the rival is running, so the two kinds of finding do not share a denominator.",
    "The offer rows read ad copy only. A discount that lives on the landing page and not in the ad does not appear here.",
  ];

  return (
    <section className="border-t border-silver/20 pt-7">
      <h3 className="font-mono text-[10.5px] font-medium uppercase tracking-[0.13em] text-slate">
        What Blot could not see
      </h3>
      <ul className="mt-3.5 max-w-[64ch] space-y-2">
        {lines.map((line) => (
          <li key={line} className="relative pl-[18px] text-[12.5px] leading-relaxed text-slate">
            <span className="absolute left-0 top-[0.62em] h-px w-[7px] bg-silver/70" />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
