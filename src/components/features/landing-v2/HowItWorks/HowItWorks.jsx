"use client";

import Image from "next/image";
import { HOW_IT_WORKS } from "@/content/landing-v2";
import BrandKitVisual from "./BrandKitVisual";
import PlanVisual from "./PlanVisual";
import ExecuteVisual from "./ExecuteVisual";
import MonitorVisual from "./MonitorVisual";

const VISUALS = {
  brand: BrandKitVisual,
  plan: PlanVisual,
  execute: ExecuteVisual,
  monitor: MonitorVisual,
};

function Step({ id, image, alt, title, caption, imgClassName }) {
  const Visual = VISUALS[id];

  return (
    <div className="flex flex-col items-center text-center h-full">
      <div className="w-28 h-28 flex items-end justify-center">
        <Image
          src={image}
          alt={alt}
          width={112}
          height={112}
          className={imgClassName || "w-28 h-28 object-contain"}
        />
      </div>
      <h3 className="text-base font-semibold text-ink mt-1">{title}</h3>
      <p className="text-sm text-slate leading-relaxed mt-1.5 mb-6 max-w-[220px]">
        {caption}
      </p>
      <div className="mt-auto flex items-center justify-center min-h-[112px]">
        <Visual />
      </div>
    </div>
  );
}

export default function HowItWorksV2() {
  return (
    <section className="pt-16 pb-24 px-6">
      <div className="max-w-6xl mx-auto">
        <h2 className="text-xs text-slate text-center mb-12 uppercase tracking-[0.2em]">
          How it works
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-14 gap-x-8">
          {HOW_IT_WORKS.map((step) => (
            <Step key={step.id} {...step} />
          ))}
        </div>
      </div>
    </section>
  );
}
