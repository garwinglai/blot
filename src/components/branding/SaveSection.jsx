/**
 * Save Section
 *
 * Displays save button and status messages
 */
export default function SaveSection({
  hasUnsavedChanges,
  isSaving,
  saveMessage,
  onSave,
}) {
  return (
    <div className="max-w-5xl mt-8">
      {hasUnsavedChanges && !saveMessage && (
        <div className="mb-3 text-sm text-brand-red">
          <span>You have unsaved changes</span>
        </div>
      )}
      <div className="flex items-center gap-4">
        <button
          onClick={onSave}
          disabled={isSaving}
          className={`px-8 py-3 rounded-lg transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed font-light ${
            hasUnsavedChanges
              ? "bg-bg-dark text-white hover:bg-bg-dark/90"
              : "border-2 border-neutral-dark/30 text-neutral-dark hover:bg-neutral-light/10"
          }`}
        >
          {isSaving ? "Saving..." : "Save changes"}
        </button>
        {saveMessage && (
          <span
            className={`text-sm ${
              saveMessage.includes("Error") ? "text-red-600" : "text-green-600"
            }`}
          >
            {saveMessage}
          </span>
        )}
      </div>
    </div>
  );
}
