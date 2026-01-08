"use client";

import { motion, AnimatePresence } from "framer-motion";
import { QueryInput } from "./QueryInput";
import { ColumnsSelector } from "./ColumnsSelector";
import { SearchSummary } from "./SearchSummary";

const STEP_TITLES = {
  1: "Who do you want to look for?",
  2: "What do you want back?",
  3: "Ready to search?",
};

const STEP_SUBTITLES = {
  2: "Select the columns of data you want",
};

const slideVariants = {
  enter: (direction) => ({ opacity: 0, x: direction > 0 ? 10 : -10 }),
  center: { opacity: 1, x: 0 },
  exit: (direction) => ({ opacity: 0, x: direction > 0 ? -10 : 10 }),
};

export function StepContent({
  step,
  direction,
  query,
  setQuery,
  refinement,
  selectedColumns,
  setSelectedColumns,
  maxResults,
  setMaxResults,
}) {
  return (
    <AnimatePresence mode="wait" custom={direction}>
      <motion.div
        key={step}
        custom={direction}
        variants={slideVariants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.15 }}
      >
        <h3 className="text-lg font-medium text-ink mb-1">
          {STEP_TITLES[step]}
        </h3>
        {STEP_SUBTITLES[step] && (
          <p className="text-sm text-slate mb-4">{STEP_SUBTITLES[step]}</p>
        )}
        {!STEP_SUBTITLES[step] && <div className="mb-3" />}

        {step === 1 && (
          <QueryInput
            query={query}
            setQuery={setQuery}
            onRefine={refinement.handleRefine}
            isRefining={refinement.isRefining}
            refinementNote={refinement.refinementNote}
            refinementError={refinement.refinementError}
            typewriterText={refinement.typewriterText}
            isTypewriting={refinement.isTypewriting}
            onQueryChange={refinement.clearRefinement}
          />
        )}

        {step === 2 && (
          <ColumnsSelector
            selectedColumns={selectedColumns}
            setSelectedColumns={setSelectedColumns}
            maxResults={maxResults}
            setMaxResults={setMaxResults}
          />
        )}

        {step === 3 && (
          <SearchSummary
            query={query}
            selectedColumns={selectedColumns}
            maxResults={maxResults}
          />
        )}
      </motion.div>
    </AnimatePresence>
  );
}
