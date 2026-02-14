"use client";

import { motion, AnimatePresence } from "motion/react";
import { LoadingSpinner } from "@/components/ui";

export default function ChatInputUploadOverlay({ isUploading }) {
  return (
    <AnimatePresence>
      {isUploading && (
      <motion.div
        key="upload-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="absolute inset-0 z-20 flex items-center justify-center rounded-[10px] bg-ink/90 backdrop-blur-sm"
      >
        <div className="flex items-center gap-3 text-paper">
          <LoadingSpinner size="sm" className="!border-paper/30 !border-t-paper !w-4 !h-4" />
          <span className="text-sm font-medium">Uploading image…</span>
        </div>
      </motion.div>
      )}
    </AnimatePresence>
  );
}
