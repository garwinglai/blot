/**
 * Leave Warning Modal
 *
 * Displays when user tries to navigate away with unsaved changes
 */
export default function LeaveWarningModal({
  isOpen,
  isSaving,
  onSave,
  onLeave,
  onCancel,
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-[fadeIn_0.2s_ease-out]">
        <h3 className="text-xl font-medium text-bg-dark mb-3">
          Unsaved changes
        </h3>
        <p className="text-sm text-neutral-dark mb-6">
          You have unsaved changes. Would you like to save before leaving?
        </p>
        <div className="flex gap-3">
          <button
            onClick={onSave}
            disabled={isSaving}
            className="flex-1 px-4 py-2.5 bg-bg-dark text-white rounded-lg hover:bg-bg-dark/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-light"
          >
            {isSaving ? "Saving..." : "Save changes"}
          </button>
          <button
            onClick={onLeave}
            disabled={isSaving}
            className="flex-1 px-4 py-2.5 border-2 border-brand-red text-brand-red rounded-lg hover:bg-brand-red/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-light"
          >
            Leave without saving
          </button>
        </div>
      </div>
    </div>
  );
}
