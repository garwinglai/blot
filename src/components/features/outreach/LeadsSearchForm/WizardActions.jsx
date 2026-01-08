"use client";

import { Button } from "@/components/ui";

export function WizardActions({
  step,
  canProceed,
  canSubmit,
  isRefining,
  isValidating,
  isTypewriting,
  isSubmitting,
  onCancel,
  onBack,
  onNext,
  onSubmit,
}) {
  const isStep1Busy = isRefining || isValidating || isTypewriting;

  return (
    <div className="flex items-center justify-between mt-6 pt-4 border-t border-silver/30">
      <Button variant="ghost" onClick={onCancel} disabled={isSubmitting || isValidating}>
        Cancel
      </Button>

      <div className="flex items-center gap-3">
        {step > 1 && (
          <Button variant="ghost" onClick={onBack} disabled={isSubmitting}>
            Back
          </Button>
        )}

        {step === 1 && (
          <Button
            variant="secondary"
            onClick={onNext}
            disabled={!canProceed || isStep1Busy}
          >
            {isValidating ? "Checking..." : "Next"}
          </Button>
        )}

        {step === 2 && (
          <Button variant="secondary" onClick={onNext} disabled={!canSubmit}>
            Next
          </Button>
        )}

        {step === 3 && (
          <Button
            variant="secondary"
            onClick={onSubmit}
            disabled={!canSubmit || isSubmitting}
          >
            {isSubmitting ? "Creating..." : "Find Leads"}
          </Button>
        )}
      </div>
    </div>
  );
}
