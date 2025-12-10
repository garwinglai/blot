"use client";

import { CenteredLayout } from "@/components/features/platform";

export default function BrandKitPage() {
  return (
    <CenteredLayout>
      <div className="text-center py-20">
        <h1 className="text-3xl font-semibold text-ink mb-4">Brand Kit</h1>
        <p className="text-slate">Colors, logo, fonts, and voice</p>
      </div>
    </CenteredLayout>
  );
}
