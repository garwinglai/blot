import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";

/**
 * Shared footer for all intake step cards.
 * Three-column grid: [Back] | [Chat about this] | [Secondary] [Continue]
 */
export default function IntakeFooter({
  onBack,
  onChatAbout,
  onContinue,
  continueLabel = "Continue",
  continueDisabled = false,
  onSecondary,
  secondaryLabel = "Skip for now",
  disabled = false,
}) {
  return (
    <div className="grid grid-cols-3 items-center pt-2 border-t border-slate/10">
      <div className="flex items-center">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={disabled}
            className="text-[12px] text-slate/50 hover:text-slate/70 transition-colors"
          >
            Back
          </button>
        )}
      </div>
      <div className="flex justify-center">
        {onChatAbout && (
          <button
            type="button"
            onClick={onChatAbout}
            disabled={disabled}
            className="flex items-center gap-1.5 text-[12px] text-slate/50 hover:text-slate/70 transition-colors"
          >
            <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
            Chat about this
          </button>
        )}
      </div>
      <div className="flex items-center justify-end gap-2">
        {onSecondary && (
          <button
            type="button"
            onClick={onSecondary}
            disabled={disabled}
            className="text-[12px] text-slate/50 hover:text-slate/70 transition-colors"
          >
            {secondaryLabel}
          </button>
        )}
        <Button
          variant="primary"
          size="sm"
          onClick={onContinue}
          disabled={disabled || continueDisabled}
        >
          {continueLabel}
        </Button>
      </div>
    </div>
  );
}
