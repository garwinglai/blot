"use client";

import Image from "next/image";

export default function CompetitorsTab() {
  return (
    <div className="text-center py-16">
      <Image
        src="/blottie/chart.png"
        alt="Competitor Analysis"
        width={120}
        height={120}
        className="mx-auto mb-6 opacity-80"
      />
      <h2 className="text-lg font-medium text-ink mb-2">Competitor Analysis</h2>
      <p className="text-slate max-w-md mx-auto">
        Coming soon — See what your competitors are running and compare their creative strategies with yours using Meta Ad Library.
      </p>
    </div>
  );
}
