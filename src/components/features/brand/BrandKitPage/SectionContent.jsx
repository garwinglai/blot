"use client";

import { motion, AnimatePresence } from "framer-motion";

export default function SectionContent({ isExpanded, children }) {
  return (
    <AnimatePresence>
      {isExpanded && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeInOut" }}
          className="overflow-hidden"
        >
          <div className="py-6 space-y-8 border border-silver/30 rounded-lg p-6 mt-4">
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
