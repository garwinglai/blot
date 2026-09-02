"use client";

import BrandSection from "./BrandSection";
import SlateTimeline from "./SlateTimeline";
import OfferGrid from "./OfferGrid";
import MovesList from "./MovesList";
import ReportLimits from "./ReportLimits";
import ReportNav from "./ReportNav";

/**
 * A competitive set, drawn the same way wherever it is read.
 *
 * ⚠️ ONE RENDERER FOR THE PRE-SIGNUP READ AND THE SIGNED-IN ONE. Both are the
 * same payload — services/onboarding/competitorResearch.js produces it, and it
 * reaches the panel through competitor_research_* rows recomposed by
 * services/research/researchPayload.js — so drawing them with two components is
 * how they drift into disagreeing about what a competitor looks like. What
 * differs between the surfaces is props.
 *
 * ⚠️ THE TWO SURFACES WANT OPPOSITE ORDERS, AND BOTH ARE RIGHT. Pre-signup the
 * findings go LAST: numbers about ads a stranger has not seen yet are a claim,
 * while the same numbers under the ads are a conclusion they just watched Blot
 * reach. In the panel the owner already bought the argument and came back to
 * work, so the answer leads and the ads underneath are the receipts.
 * `summaryFirst` is which of those two readers is holding it.
 *
 * ⚠️ FOUR SECTIONS, AND THEY ANSWER FOUR QUESTIONS. Who you are up against, what
 * they put on the table, what has survived, and what to do about it. The stat
 * row, the slate bar chart, the angle bar list and the hook comma-list are all
 * gone: they described the set from four angles without ever reaching a
 * decision, and two of them drew a chart of a single value.
 *
 * ⚠️ IT NEEDS AN @container ANCESTOR. The brand grids and the nav are
 * container-queried, not viewport-queried, because both surfaces sit beside a
 * column the reader can resize.
 */
export default function CompetitorReport({
  competitors,
  businessName,
  brandSectionId,
  summaryFirst = false,
}) {
  const brands = competitors?.brands || [];
  if (!brands.length) return null;

  /**
   * ⚠️ `findings` IS THE NEW SHAPE AND `winners` IS THE OLD ONE. Runs stored
   * before the findings table existed carry only winners, and they still render
   * — as read-kind findings, which is exactly what a winner always was.
   */
  const findings = Array.isArray(competitors.findings) && competitors.findings.length
    ? competitors.findings
    : (competitors.winners || []).map((w) => ({
      kind: "proven_pattern",
      evidence_kind: "read",
      label: w.pattern,
      detail: w.why,
      applies_to: w.applies_to,
    }));

  const sectionId = brandSectionId || ((b, i) => `rival-${b.page_id || i}`);

  const findingsBlock = (
    <>
      <SlateTimeline brands={brands} />
      <OfferGrid brands={brands} />
      <MovesList findings={findings} businessName={businessName} />
    </>
  );

  const sections = brands.map((brand, i) => (
    <BrandSection
      key={brand.page_id || brand.page_name}
      id={sectionId(brand, i)}
      brand={brand}
      index={i + 1}
      divided={i > 0 || summaryFirst}
    />
  ));

  const body = (
    <div className="min-w-0 space-y-7">
      {/* ⚠️ THE READ LEADS, AND IT IS THE ONLY PROSE ABOVE THE EVIDENCE. It used
          to sit inside the chart card, which put a model's sentence inside a
          frame that otherwise contains nothing but arithmetic. */}
      {competitors.read && (
        <p className="max-w-[46ch] text-[17px] font-medium leading-snug tracking-[-0.008em] text-ink">
          {competitors.read}
        </p>
      )}
      {summaryFirst ? (
        <>
          {findingsBlock}
          {sections}
        </>
      ) : (
        <>
          {sections}
          {findingsBlock}
        </>
      )}
      <ReportLimits findings={findings} market={competitors.market} />
    </div>
  );

  // The nav is a panel affordance. Pre-signup there is one page being read once,
  // top to bottom, and a jump list is chrome in the way.
  if (!summaryFirst) return body;

  return (
    <div className="@[52rem]:grid @[52rem]:grid-cols-[9rem_minmax(0,1fr)] @[52rem]:gap-6">
      <ReportNav
        brands={brands}
        sectionId={sectionId}
        movesCount={findings.length}
        hasOffers={brands.some((b) => (b.ads || []).some((a) => a?.offer_kinds?.length || a?.angle))}
      />
      {body}
    </div>
  );
}
