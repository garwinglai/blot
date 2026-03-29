"use client";

import { motion } from "motion/react";
import { CheckCircleIcon as CheckCircleSolid } from "@heroicons/react/24/solid";

export default function ChecklistComplete() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, type: "spring", bounce: 0.3 }}
      className="flex flex-col items-center justify-center py-6 gap-2"
    >
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 0.1, type: "spring", bounce: 0.4 }}
      >
        <CheckCircleSolid className="w-10 h-10 text-plum" />
      </motion.div>
      <p className="text-sm font-medium text-ink">All done!</p>
      <p className="text-xs text-slate">You&apos;re ready to go</p>
    </motion.div>
  );
}
