"use client";

import dynamic from "next/dynamic";

const BusinessContextSection = dynamic(
  () => import("../../brand/BusinessContextSection").then((m) => m.BusinessContextSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const LogoSection = dynamic(
  () => import("../../brand/LogoSection").then((m) => m.LogoSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const ProductImagesSection = dynamic(
  () => import("../../brand/ProductImagesSection").then((m) => m.ProductImagesSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const MessagingSection = dynamic(
  () => import("../../brand/MessagingSection").then((m) => m.MessagingSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);

export default function BrandInfoTab({ brandKit }) {
  return (
    <>
      <BusinessContextSection business={brandKit.business} onUpdate={brandKit.updateBusiness} />
      <div className="mt-8 pt-6 border-t border-silver/30">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
            <LogoSection />
          </div>
          <div>
            <h3 className="text-sm font-medium text-ink mb-3">Your Images</h3>
            <ProductImagesSection />
          </div>
        </div>
      </div>
      <div className="mt-8 pt-6 border-t border-silver/30">
        <MessagingSection wordsToAvoid={brandKit.wordsToAvoid} onUpdateWordsToAvoid={brandKit.updateWordsToAvoid} />
      </div>
    </>
  );
}
