"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { GradientTile, ErrorMessage } from "@/components/ui";
import { createLeadSearch } from "@/hooks";
import { buildEnrichmentConfig } from "@/data/leadEnrichments";
import { useQueryRefinement } from "./useQueryRefinement";
import { CollapsedButton } from "./CollapsedButton";
import { StepIndicator } from "./StepIndicator";
import { StepContent } from "./StepContent";
import { WizardActions } from "./WizardActions";
import { SearchProgress } from "./SearchProgress";

export function LeadsSearchForm({ onSearchCreated, onSearchStart, onSearchComplete, showGlow = false }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState(1); // 1 = forward, -1 = back
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [activeSearch, setActiveSearch] = useState(null);
  const [error, setError] = useState(null);

  // Form state
  const [query, setQuery] = useState("");
  const [selectedColumns, setSelectedColumns] = useState(new Set(["email"]));
  const [maxResults, setMaxResults] = useState(null);

  // Refinement state via hook
  const refinement = useQueryRefinement(query, setQuery);

  const canProceed = query.trim().length > 0;
  const canSubmit = canProceed && selectedColumns.size > 0 && maxResults !== null;

  const handleStepChange = (newStep) => {
    setDirection(newStep > step ? 1 : -1);
    setStep(newStep);
  };

  const handleNext = async () => {
    if (step === 1 && canProceed) {
      // Validate query before proceeding
      const isValid = await refinement.validateQuery();
      if (isValid) {
        refinement.clearRefinement();
        handleStepChange(2);
      }
    } else if (step === 2 && canSubmit) {
      handleStepChange(3);
    }
  };

  const handleBack = () => handleStepChange(step - 1);

  const handleCancel = () => {
    setIsExpanded(false);
    setStep(1);
    refinement.clearRefinement();
    setError(null);
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError(null);

    // Show progress immediately within the same tile
    setShowProgress(true);
    onSearchStart?.();

    try {
      const enrichments = buildEnrichmentConfig(selectedColumns);
      const result = await createLeadSearch({ query, enrichments, count: maxResults });
      setActiveSearch(result.search);
      onSearchCreated?.(result.search);
    } catch (err) {
      setError(err.message || "Failed to create search");
      setShowProgress(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProgressComplete = async () => {
    const searchId = activeSearch?.id;

    // Call parent first - this will fetch data and wait for it
    await onSearchComplete?.(searchId);

    // THEN close the progress tile (data is now ready)
    setShowProgress(false);
    setActiveSearch(null);
    setIsExpanded(false);
    setQuery("");
    refinement.clearRefinement();
    setStep(1);
  };

  const handleProgressCancel = () => {
    setShowProgress(false);
    setActiveSearch(null);
  };

  if (!isExpanded && !showProgress) {
    return <CollapsedButton showGlow={showGlow} onClick={() => setIsExpanded(true)} />;
  }

  return (
    <GradientTile className="overflow-hidden">
      {showProgress ? (
        <SearchProgress
          search={activeSearch}
          isSearching={isSubmitting}
          onComplete={handleProgressComplete}
          onCancel={handleProgressCancel}
        />
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          className="p-6"
        >
          <StepIndicator
            step={step}
            setStep={handleStepChange}
            canProceedToStep2={canProceed}
            canProceedToStep3={canSubmit}
          />

          <StepContent
            step={step}
            direction={direction}
            query={query}
            setQuery={setQuery}
            refinement={refinement}
            selectedColumns={selectedColumns}
            setSelectedColumns={setSelectedColumns}
            maxResults={maxResults}
            setMaxResults={setMaxResults}
          />

          <ErrorMessage message={error} className="mt-4" />

          <WizardActions
            step={step}
            canProceed={canProceed}
            canSubmit={canSubmit}
            isRefining={refinement.isRefining}
            isValidating={refinement.isValidating}
            isTypewriting={refinement.isTypewriting}
            isSubmitting={isSubmitting}
            onCancel={handleCancel}
            onBack={handleBack}
            onNext={handleNext}
            onSubmit={handleSubmit}
          />
        </motion.div>
      )}
    </GradientTile>
  );
}
