"use client";

import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui";

const DOT_COUNT = 5;

function ProgressDots({ progress }) {
  const filledCount = Math.floor((progress / 100) * DOT_COUNT);

  return (
    <div className="flex items-center gap-3 mt-6">
      {Array.from({ length: DOT_COUNT }).map((_, i) => {
        const isFilled = i < filledCount;
        const isLoading = i === filledCount; // Next dot to be filled

        return (
          <div
            key={i}
            className={`w-5 h-5 rounded-sm ${
              isFilled
                ? "nav-glow-dot"
                : isLoading
                  ? "bg-transparent nav-glow-border"
                  : "bg-transparent border border-ink/40"
            }`}
          />
        );
      })}
    </div>
  );
}

/**
 * SearchProgress - Shows progress during a lead search
 *
 * With Firecrawl, the search happens synchronously in the API call.
 * This component shows a loading state while waiting, then immediately
 * completes when the API returns.
 */
export function SearchProgress({ search, isSearching, onComplete, onCancel }) {
  const [fakeProgress, setFakeProgress] = useState(0);
  const hasCalledComplete = useRef(false);

  // Check if search is completed
  const isCompleted = search?.status === "completed";
  const isFailed = search?.status === "failed";

  // Animate progress while searching
  useEffect(() => {
    if (isCompleted || isFailed || !isSearching) return;

    const interval = setInterval(() => {
      setFakeProgress((prev) => {
        if (prev >= 80) return prev; // Cap at 80% until real completion
        const increment = prev < 40 ? 8 : prev < 60 ? 5 : 3;
        return Math.min(prev + increment, 80);
      });
    }, 4000);

    return () => clearInterval(interval);
  }, [isCompleted, isFailed, isSearching]);

  // Jump to 100% when complete
  useEffect(() => {
    if (isCompleted) {
      setFakeProgress(100);
    }
  }, [isCompleted]);

  // Call onComplete when search finishes
  useEffect(() => {
    if (isCompleted && !hasCalledComplete.current) {
      hasCalledComplete.current = true;
      // Small delay so user sees 100% before closing
      setTimeout(() => {
        onComplete?.();
      }, 500);
    }
  }, [isCompleted, onComplete]);

  const progress = isCompleted ? 100 : fakeProgress;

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
              There was an issue finding results for your search.
              Try adjusting your criteria or search again.
            </p>
            <div className="flex items-center gap-3 mt-4">
              <Button variant="primary" onClick={onCancel}>
                Try Again
              </Button>
            </div>
          </>
        ) : isCompleted ? (
          <>
            <p className="nav-glow-text text-lg">Found your leads!</p>
            <p className="text-sm text-slate mt-1">
              {search?.result_count || 0} results found
            </p>
            <ProgressDots progress={100} />
          </>
        ) : (
          <>
            <p className="nav-glow-text text-lg">Finding your leads</p>
            <p className="text-sm text-slate mt-1">
              Searching and extracting company data...
            </p>

            <ProgressDots progress={progress} />

            <p className="text-xs text-slate/60 mt-6">
              This usually takes just a minute or two.
            </p>
          </>
        )}
      </div>
    </motion.div>
  );
}
