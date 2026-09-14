"use client";

/**
 * What this report could not see. Naming the sample size and blind spots is
 * what lets the rest of the page be trusted.
 *
 * It must not repeat a finding. The sample line is only a fallback for runs
 * stored without a `sample_limit` finding.
 *
 * The denominator line stays because nothing else explains it. Angles and
 * offers are read off the tagged display slice, while dates and formats are
 * counted over the whole stored library.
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
