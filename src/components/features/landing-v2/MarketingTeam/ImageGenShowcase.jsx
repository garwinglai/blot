"use client";

import { motion } from "motion/react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { MARKETING_TEAM } from "@/content/landing-v2";

// Featured wow visual: one product photo → on-brand ad variations.
export default function ImageGenShowcase() {
  const { imageGen } = MARKETING_TEAM;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.55 }}
      className="rounded-2xl border border-slate/15 bg-paper shadow-xl shadow-ink/5 p-6 md:p-10"
    >
      <div className="max-w-xl mb-8">
        <h3 className="text-xl md:text-2xl font-semibold text-ink tracking-tight">
          {imageGen.title}
        </h3>
        <p className="mt-2 text-base text-ink/75 leading-relaxed">{imageGen.body}</p>
      </div>

      <div className="flex flex-col md:flex-row items-center gap-5 md:gap-7">
        <div className="w-40 h-40 shrink-0 rounded-xl border border-slate/15 bg-slate/5 flex items-center justify-center">
          <span className="text-[11px] text-slate uppercase tracking-wide">Your product</span>
        </div>

        <ArrowRightIcon className="w-6 h-6 text-slate/40 rotate-90 md:rotate-0 shrink-0" />

        <div className="grid grid-cols-3 gap-3 flex-1 w-full">
          {[0, 1, 2].map((i) => (
            <MiniAd key={i} i={i} />
          ))}
        </div>
      </div>
    </motion.div>
  );
}

const GRADS = [
  "from-apricot/40 to-grape/30",
  "from-grape/40 to-plum/30",
  "from-plum/30 to-apricot/40",
];

function MiniAd({ i }) {
  return (
    <div className="rounded-lg border border-slate/15 bg-white overflow-hidden">
      <div className={`aspect-square bg-gradient-to-br ${GRADS[i]}`} />
      <div className="px-2 py-2">
        <div className="h-1.5 w-3/4 rounded-full bg-slate/25" />
        <div className="mt-2 h-3 w-10 rounded bg-coal/80" />
      </div>
    </div>
  );
}
