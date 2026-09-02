"use client";

import { angleMatrix } from "@/lib/ads/research/angleMatrix";
import BrandSection from "./BrandSection";
import CompetitorCharts from "./CompetitorCharts";
import WinnersList from "./WinnersList";
import ReportNav from "./ReportNav";
import AngleMatrix from "./AngleMatrix";

/**
 * A competitive set, drawn the same way wherever it is read.
 *
 * ⚠️ ONE RENDERER FOR THE PRE-SIGNUP READ AND THE SIGNED-IN ONE. Both are the
 * same payload — services/onboarding/competitorResearch.js produces it, and the
 * claim copies it into competitor_research_runs untouched — so drawing them with
 * two components is how they drift into disagreeing about what a competitor
 * looks like. What differs between the surfaces is props.
 *
 * ⚠️ THE TWO SURFACES WANT OPPOSITE ORDERS, AND BOTH ARE RIGHT. Pre-signup the
 * charts go LAST: numbers about ads a stranger has not seen yet are a claim,
 * while the same numbers under the ads are a conclusion they just watched Blot
 * reach — that order was learned the hard way and it is what earns the signup.
 * In the panel the owner already bought the argument and came back to work, so
 * the summary belongs at the top where a report's summary goes. `summaryFirst`
 * is which of those two readers is holding it, not a style preference.
 *
 * ⚠️ IT NEEDS AN @container ANCESTOR. The brand grids and the nav are
 * container-queried, not viewport-queried, because both surfaces sit beside a
 * column the reader can resize. Rendering this outside one collapses every grid
 * to a single column and pins the nav to its narrow layout.
 */
export default function CompetitorReport({
  competitors,
  businessName,
  brandSectionId,
  summaryFirst = false,
}) {
  const brands = competitors?.brands || [];
  if (!brands.length) return null;

  const winners = Array.isArray(competitors.winners) ? competitors.winners : [];
  const sectionId = brandSectionId || ((b, i) => `rival-${b.page_id || i}`);

  const charts = <CompetitorCharts competitors={competitors} />;
  const sections = brands.map((brand, i) => (
    <BrandSection
      key={brand.page_id || brand.page_name}
      id={sectionId(brand, i)}
      brand={brand}
      index={i + 1}
      divided={i > 0}
    />
  ));

  const findings = (
    <>
      {charts}
      <AngleMatrix brands={brands} />
      <WinnersList winners={winners} businessName={businessName} />
    </>
  );

  /**
   * ⚠️ THE TWO SURFACES PUT THE ADS AND THE FINDINGS IN OPPOSITE ORDERS, AND BOTH
   * ARE RIGHT. Pre-signup the ads come first: a stranger has no reason to believe
   * "four of five rivals lead on price" until they have seen the ads it counts,
   * so the evidence has to arrive before the verdict. That order was learned the
   * hard way and it is what earns the signup.
   *
   * In the panel the owner has already bought the argument and came back to
   * work. They want the answer, and the ads underneath it are the receipts they
   * check when a line surprises them. (User's call, 2026-09-01.)
   */
  const body = (
    <div className="min-w-0 space-y-7">
      {summaryFirst ? (
        <>
          {findings}
          {sections}
        </>
      ) : (
        <>
          {sections}
          {findings}
        </>
      )}
    </div>
  );

  // The nav is a panel affordance. Pre-signup there are three brands on a page
  // being read once, top to bottom, and a jump list is chrome in the way.
  if (!summaryFirst) return body;

  return (
    <div className="@[52rem]:grid @[52rem]:grid-cols-[9rem_minmax(0,1fr)] @[52rem]:gap-6">
      <ReportNav
        brands={brands}
        sectionId={sectionId}
        winnersCount={winners.length}
        hasAngles={angleMatrix(brands).length >= 2}
      />
      {body}
    </div>
  );
}
