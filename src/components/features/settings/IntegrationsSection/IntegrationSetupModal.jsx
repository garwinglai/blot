"use client";

import { SyncIcon, ModalPortal } from "@/components/ui";

export default function IntegrationSetupModal({ integration, onClose, onRefresh, syncing }) {
  if (!integration?.setupSteps) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-coal/50 backdrop-blur-sm" onClick={onClose} />

        <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 p-6 max-h-[90vh] overflow-y-auto">
          <ModalHeader integration={integration} onClose={onClose} />
          <StepsList steps={integration.setupSteps} />
          <ModalActions onRefresh={onRefresh} onClose={onClose} syncing={syncing} />
        </div>
      </div>
    </ModalPortal>
  );
}

function ModalHeader({ integration, onClose }) {
  return (
    <div className="flex items-start justify-between mb-4">
      <div>
        <h2 className="text-lg font-semibold text-ink">Complete Your {integration.name} Setup</h2>
        <p className="text-sm text-slate mt-1">
          To use {integration.name} with Blot, complete the following steps.
        </p>
      </div>
      <button onClick={onClose} className="p-1 text-slate hover:text-ink">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function StepsList({ steps }) {
  return (
    <div className="space-y-4 mb-6">
      {steps.map((step, index) => (
        <div key={index} className="flex gap-3">
          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-plum/10 text-plum text-sm font-medium flex items-center justify-center">
            {index + 1}
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-medium text-ink">{step.title}</h3>
            <p className="text-xs text-slate mt-0.5">{step.description}</p>
            {step.link && (
              <a href={step.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-plum hover:underline mt-1">
                {step.linkText}
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ModalActions({ onRefresh, onClose, syncing }) {
  return (
    <div className="flex gap-3">
      <button
        onClick={onRefresh}
        disabled={syncing}
        className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-plum text-on-plum rounded-lg hover:bg-plum/90 disabled:opacity-50"
      >
        {syncing ? <><SyncIcon className="w-4 h-4" spinning />Checking...</> : "Refresh Connection"}
      </button>
      <button onClick={onClose} className="px-4 py-2 text-slate hover:text-ink">
        I'll do this later
      </button>
    </div>
  );
}
