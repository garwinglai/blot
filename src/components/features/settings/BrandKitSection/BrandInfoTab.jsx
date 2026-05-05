"use client";

import dynamic from "next/dynamic";

const Skel = ({ rows = 3 }) => (
  <div className="space-y-2">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-3 bg-silver/40 rounded animate-pulse"
        style={{ width: `${90 - i * 12}%` }}
      />
    ))}
  </div>
);

const BusinessContextSection = dynamic(
  () => import("../../brand/BusinessContextSection").then((m) => m.BusinessContextSection),
  { loading: () => <Skel rows={4} /> }
);
const LogoSection = dynamic(
  () => import("../../brand/LogoSection").then((m) => m.LogoSection),
  {
    loading: () => (
      <div className="bg-silver/30 rounded-md w-full h-24 animate-pulse" />
    ),
  }
);
const ProductImagesSection = dynamic(
  () => import("../../brand/ProductImagesSection").then((m) => m.ProductImagesSection),
  {
    loading: () => (
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="bg-silver/30 rounded-md h-20 animate-pulse" />
        ))}
      </div>
    ),
  }
);
const MessagingSection = dynamic(
  () => import("../../brand/MessagingSection").then((m) => m.MessagingSection),
  { loading: () => <Skel rows={3} /> }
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
