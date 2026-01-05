"use client";

import { PageTransition } from "@/components/ui";

export default function GeneratorPage() {
  return (
    <PageTransition>
      <div className="max-w-5xl mx-auto px-4 pt-24 pb-12">
        <header className="mb-8">
          <h1 className="text-2xl font-semibold text-ink">Ad Generator</h1>
          <p className="text-slate mt-1">Create high-converting ads for your brand</p>
        </header>

        <div className="rounded-xl border border-silver/30 bg-silver/10 p-12 text-center">
          <p className="text-slate">Coming soon</p>
        </div>
      </div>
    </PageTransition>
  );
}
