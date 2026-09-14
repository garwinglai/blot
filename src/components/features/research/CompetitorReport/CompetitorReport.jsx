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
 * ⚠️ One renderer for the pre-signup read and the signed-in one. Both are the
 * same payload — services/onboarding/competitorResearch.js produces it, and it
 * reaches the panel through competitor_research_* rows recomposed by
 * services/research/researchPayload.js — so the surfaces differ only in props.
 *
 * The two surfaces want opposite orders. Pre-signup the findings go last, as a
 * conclusion under ads the reader just saw. In the panel the answer leads and
 * the ads underneath are the receipts. `summaryFirst` picks which.
 *
 * Four sections answer four questions: who you are up against, what they put on
 * the table, what has survived, and what to do about it.
 *
 * ⚠️ It needs an @container ancestor. The brand grids and the nav are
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
   * ⚠️ Some stored runs carry only `winners`, not `findings`. They still render,
   * as read-kind findings.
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
      {/* The read leads, and it is the only prose above the evidence. */}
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
