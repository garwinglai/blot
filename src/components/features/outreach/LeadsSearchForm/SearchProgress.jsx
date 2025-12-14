"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui";
import { useLeadSearch } from "@/hooks";

const DOT_COUNT = 5;

function ProgressDots({ progress }) {
  const filledCount = Math.floor((progress / 100) * DOT_COUNT);

  return (
    <div className="flex items-center gap-2.5 mt-4">
      {Array.from({ length: DOT_COUNT }).map((_, i) => {
        const isFilled = i < filledCount;

        return (
          <div
            key={i}
            className={`w-2.5 h-2.5 rounded-sm ${
              isFilled ? "bg-ink" : "bg-transparent border border-ink/40"
            }`}
          />
        );
      })}
    </div>
  );
}

export function SearchProgress({ search, onComplete, onCancel }) {
  const { isCompleted, isFailed, search: liveSearch } = useLeadSearch(search?.id);
  const [fakeProgress, setFakeProgress] = useState(10);

  // Simulate progress when we don't have real data
  useEffect(() => {
    if (isCompleted || isFailed) return;

    const interval = setInterval(() => {
      setFakeProgress((prev) => {
        if (prev >= 90) return prev;
        const increment = prev < 50 ? 8 : prev < 70 ? 4 : 2;
        return Math.min(prev + increment, 90);
      });
    }, 2000);

    return () => clearInterval(interval);
  }, [isCompleted, isFailed]);

  const realProgress = liveSearch?.progress?.percent || 0;
  const progress = realProgress > 0 ? realProgress : fakeProgress;

  // Call onComplete when search finishes
  // Only depend on isCompleted to prevent multiple calls from onComplete reference changes
  useEffect(() => {
    if (isCompleted) {
      onComplete?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCompleted]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="p-6"
    >
      <div className="flex flex-col items-center justify-center text-center py-4">
        {isFailed ? (
          <>
            <p className="text-ink font-medium">Search couldn&apos;t complete</p>
            <p className="text-sm text-slate mt-1">
              Your criteria might be too specific, or there was an issue
              connecting to our data provider.
            </p>
            <div className="flex items-center gap-3 mt-4">
              <Button variant="primary" onClick={onCancel}>
                Try Again
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="nav-glow-text text-lg">Finding your leads</p>
            <p className="text-sm text-slate mt-1">This should just take a minute</p>

            <ProgressDots progress={progress} />

            <p className="text-xs text-slate/60 mt-4">
              Feel free and grab a coffee.  Or if needed, you can safely leave this page and we'll finish the search in the background.
            </p>
          </>
        )}
      </div>
    </motion.div>
  );
}
