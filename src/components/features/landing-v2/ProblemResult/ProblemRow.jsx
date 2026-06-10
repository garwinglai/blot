"use client";

import { motion } from "motion/react";

const EASE = [0.22, 1, 0.36, 1];

// One problem → result row. Alternates text/visual sides by index.
export default function ProblemRow({ index, problem, result, children }) {
  const flip = index % 2 === 1;

  return (
    <div className="grid md:grid-cols-2 gap-8 md:gap-12 items-center">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.5, ease: EASE }}
        className={flip ? "md:order-2" : ""}
      >
        <h3 className="text-2xl md:text-3xl font-semibold text-ink tracking-tight">{problem}</h3>
        <p className="mt-3 text-base md:text-lg text-ink/75 leading-relaxed max-w-md">{result}</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 28 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.55, ease: EASE, delay: 0.08 }}
        className={`flex justify-center ${flip ? "md:order-1" : ""}`}
      >
        {children}
      </motion.div>
    </div>
  );
}
