"use client";

import { motion } from "motion/react";

// Same shape as WelcomeMessage — Blottie beside the greeting up top, tip
// floated into the left gutter on a wide panel and in the flow otherwise — so
// nothing jumps when the checklist data lands. mt-20 matches the space
// BlobbyHeader reserves above Blottie for its blob trail.
//
// Shaped bars alone answer "something is loading" but not "what". This request
// can take ten seconds, which is long enough that the user deserves to be told
// which page they're waiting on.
export default function WelcomeSkeleton() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="max-w-xl mx-auto -mt-12"
    >
      {/* Held at zero opacity for 700ms, so a fast load never flashes the word
          "Loading" and a slow one still explains itself. Sits inside the space
          the greeting reserves below, so adding it doesn't move the bars. */}
      <div
        className="flex items-center justify-center gap-2 mt-10 text-sm text-slate animate-fade-in"
        style={{ animationDelay: "700ms" }}
      >
        <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-slate/30 border-t-slate animate-spin" />
        Loading your Getting Started page
      </div>

      {/* Greeting placeholder */}
      <div className="flex items-end gap-4 mb-8 mt-6">
        <div className="w-[72px] h-[72px] shrink-0 rounded-full bg-slate/10 animate-pulse" />
        <div className="flex-1 min-w-0 pb-1 space-y-2.5">
          <div className="h-6 w-52 rounded-lg bg-slate/10 animate-pulse" />
          <div className="h-4 w-64 rounded bg-slate/8 animate-pulse" />
        </div>
      </div>

      <div className="relative">
        {/* Tip placeholder */}
        <div className="mb-5 w-full h-28 rounded-xl bg-slate/8 animate-pulse @[66rem]/idle:absolute @[66rem]/idle:top-0 @[66rem]/idle:right-full @[66rem]/idle:mr-6 @[66rem]/idle:mb-0 @[66rem]/idle:w-48" />

        {/* Checklist placeholder */}
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="w-full h-9 rounded-lg bg-slate/8 animate-pulse" />
          ))}
        </div>
      </div>
    </motion.div>
  );
}
