"use client";

import { CenteredLayout } from "@/components/features/platform";

export default function AssetsPage() {
  return (
    <CenteredLayout>
      <div className="text-center py-20">
        <h1 className="text-3xl font-semibold text-ink mb-4">Assets</h1>
        <p className="text-slate">Upload and manage brand assets</p>
      </div>
    </CenteredLayout>
  );
}
