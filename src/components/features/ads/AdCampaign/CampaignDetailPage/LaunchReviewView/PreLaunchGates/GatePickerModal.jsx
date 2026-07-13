"use client";

import { Modal } from "@/components/ui/Modal";

// Shared single-select picker for the launch-review gates (Facebook page, ad
// account). Presentational — the caller supplies state via useGatePicker. Radio
// list with a "Current" badge on the active pin; one Save button.
export default function GatePickerModal({
  isOpen, onClose, title, prompt, noun = "option", picker, emptyHint = null,
}) {
  const { items, currentId, loading, fetchError, selectedId, setSelectedId, submitting, submitError, submit, retry } = picker;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} showCloseButton maxWidth="max-w-md">
      {loading ? (
        <div className="py-8 flex flex-col items-center">
          <span className="w-5 h-5 rounded-full border-2 border-slate/40 border-t-plum animate-spin" />
          <p className="text-[12px] text-slate/70 mt-3">Loading your {noun}s…</p>
        </div>
      ) : fetchError || items.length === 0 ? (
        <>
          <p className="text-[14px] text-slate leading-relaxed mb-4">
            {fetchError ? `Couldn't load ${noun}s (${fetchError}).` : `No ${noun}s found on your Meta account yet.`}
            {emptyHint ? ` ${emptyHint}` : ""}
          </p>
          <button
            type="button"
            onClick={retry}
            className="block w-full text-center text-[13px] font-medium bg-plum text-cream hover:bg-plum/90 px-4 py-2.5 rounded-md transition-colors"
          >
            Check again
          </button>
        </>
      ) : (
        <>
          {prompt && <p className="text-[13px] text-slate leading-relaxed mb-3">{prompt}</p>}
          <div className="space-y-2 mb-4 max-h-64 overflow-y-auto">
            {items.map((it) => (
              <label
                key={it.id}
                className={`flex items-start gap-3 p-3 rounded-md border transition-colors ${
                  submitting ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                } ${selectedId === it.id ? "border-plum bg-plum/[0.04]" : "border-ink/10 hover:bg-coal/[0.02]"}`}
              >
                <input
                  type="radio"
                  name="gate-pick"
                  value={it.id}
                  checked={selectedId === it.id}
                  onChange={() => setSelectedId(it.id)}
                  disabled={submitting}
                  className="mt-0.5 accent-plum"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-ink truncate">
                    {it.name}
                    {currentId === it.id && (
                      <span className="ml-2 text-[10px] font-medium text-slate bg-coal/[0.06] px-1.5 py-0.5 rounded align-middle">
                        Current
                      </span>
                    )}
                  </p>
                  {it.sublabel && <p className="text-[11px] text-slate/70 truncate">{it.sublabel}</p>}
                </div>
              </label>
            ))}
          </div>
          {submitError && <p className="text-[12px] text-apricot mb-2">{submitError}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={!selectedId || selectedId === currentId || submitting}
            className="w-full inline-flex items-center justify-center gap-2 text-[13px] font-medium bg-plum text-cream hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2.5 rounded-md transition-colors"
          >
            {submitting && <span className="w-3 h-3 rounded-full border-2 border-cream border-t-transparent animate-spin" />}
            {submitting ? "Saving…" : `Use this ${noun}`}
          </button>
        </>
      )}
    </Modal>
  );
}
