"use client";

import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui";
import { useLeadSearch } from "@/hooks";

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

export function SearchProgress({ search, onComplete, onCancel }) {
  const { isCompleted, isFailed, progress: exaProgress } = useLeadSearch(search?.id);
  const [fakeProgress, setFakeProgress] = useState(0);

  // Check if Exa is responding with progress data (even if completion is 0)
  const hasExaData = exaProgress !== null && exaProgress !== undefined;

  // Only use fake progress if Exa isn't responding at all
  // Once Exa starts responding, trust its completion value
  useEffect(() => {
    if (isCompleted || isFailed || hasExaData) return;

    const interval = setInterval(() => {
      setFakeProgress((prev) => {
        if (prev >= 80) return prev; // Cap at 80% (4 dots) until real completion
        const increment = prev < 40 ? 5 : prev < 60 ? 3 : 2;
        return Math.min(prev + increment, 80);
      });
    }, 3000);

    return () => clearInterval(interval);
  }, [isCompleted, isFailed, hasExaData]);

  // Get real progress from Exa API
  const realCompletion = exaProgress?.completion || 0;
  const timeLeft = exaProgress?.timeLeft;

  // Use Exa's progress if available, otherwise use fake progress
  const progress = hasExaData ? realCompletion : fakeProgress;

  // Format time remaining message
  const foundCount = exaProgress?.found || 0;
  const getTimeMessage = () => {
    // Still searching, no results yet
    if (foundCount === 0) return "Calculating estimated completion time";
    // Have results, show time estimate
    if (!timeLeft || timeLeft <= 0) return "This should just take a minute";
    if (timeLeft < 60) return "Almost there!";
    const minutes = Math.ceil(timeLeft / 60);
    return `Should finish up in ${minutes} minute${minutes > 1 ? "s" : ""}`;
  };

  // Call onComplete when search finishes
  // Use a ref to track if we've already called onComplete to prevent duplicate calls
  const hasCalledComplete = useRef(false);
  useEffect(() => {
    if (isCompleted && !hasCalledComplete.current) {
      hasCalledComplete.current = true;
      onComplete?.();
    }
  }, [isCompleted, onComplete]);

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
            <p className="text-sm text-slate mt-1">{getTimeMessage()}</p>

            <ProgressDots progress={progress} />

            <p className="text-xs text-slate/60 mt-6">
              If needed, you can safely leave this page.
              <br />
              The search will continue in the background.
            </p>
          </>
        )}
      </div>
    </motion.div>
  );
}
