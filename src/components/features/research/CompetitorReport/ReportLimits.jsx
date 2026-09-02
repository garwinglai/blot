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
 * ⚠️ THE SAMPLE LINE IS DATA, NOT COPY. It comes from the `sample_limit` finding,
 * which counts rivals kept against advertisers found. Writing it as static text
 * would let it drift from the run it describes.
 */
export default function ReportLimits({ findings = [], market }) {
  const sample = findings.find((f) => f.kind === "sample_limit");
  const brands = market?.brands ?? 0;
  if (!brands) return null;

  const lines = [
    "Meta publishes no spend, no impressions and no click-through. Nothing here is a performance number.",
    "Ads switched off before today are gone from the Ad Library, so a killed winner looks identical to an idea nobody tried.",
    sample
      ? `${sample.numerator} of ${sample.denominator} advertisers found cleared the bar. A small set, and one strong new entrant would change the counts above.`
      : `${brands} advertiser${brands === 1 ? "" : "s"} in this set. One strong new entrant would change the counts above.`,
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
