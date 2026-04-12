"use client";

import { motion } from "motion/react";

export default function WelcomeSkeleton() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="text-center max-w-xl mx-auto"
    >
      {/* Blottie placeholder */}
      <div className="flex justify-center mb-4">
        <div className="w-[72px] h-[72px] rounded-full bg-slate/10 animate-pulse" />
      </div>

      {/* Heading placeholder */}
      <div className="h-7 w-52 mx-auto rounded-lg bg-slate/10 animate-pulse mb-3" />

      {/* Subtext placeholder */}
      <div className="space-y-2 mb-8 max-w-md mx-auto">
        <div className="h-4 w-72 mx-auto rounded bg-slate/8 animate-pulse" />
        <div className="h-4 w-56 mx-auto rounded bg-slate/8 animate-pulse" />
      </div>

      {/* Prompt button placeholders */}
      <div className="mt-6 space-y-2.5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="w-full h-11 rounded-xl bg-slate/8 animate-pulse"
          />
        ))}
      </div>
    </motion.div>
  );
}
