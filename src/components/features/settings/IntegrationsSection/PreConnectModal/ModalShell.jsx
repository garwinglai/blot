"use client";

import { ModalPortal } from "@/components/ui";

export default function ModalShell({ title, onClose, children }) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-coal/50 backdrop-blur-sm" onClick={onClose} />

        <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 p-6">
          <div className="flex items-start justify-between mb-4">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <button onClick={onClose} className="p-1 text-slate hover:text-ink">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      </div>
    </ModalPortal>
  );
}
