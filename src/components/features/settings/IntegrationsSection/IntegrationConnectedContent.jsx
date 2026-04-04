"use client";

export default function IntegrationConnectedContent({ name, subtitle, buttonLabel = "Go to Assets", onGoToAssets, onClose }) {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 flex items-center gap-2">
        <svg className="w-4 h-4 shrink-0 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        <span className="text-sm text-emerald-700">{name} has been connected</span>
      </div>
      <p className="text-sm text-slate">{subtitle}</p>
      <button
        onClick={onGoToAssets}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
      >
        {buttonLabel}
      </button>
      <button
        onClick={onClose}
        className="w-full text-center text-sm text-slate hover:text-ink transition-colors"
      >
        Done
      </button>
    </div>
  );
}
