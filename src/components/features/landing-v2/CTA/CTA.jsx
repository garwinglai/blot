export default function CTAV2({ onOpenSignup, onOpenContact }) {
  return (
    <div className="flex h-full items-center justify-center px-6 py-10">
      <div className="w-full max-w-xs text-center">
        <p className="text-xl md:text-2xl font-medium text-ink leading-snug mb-6">
          Stop guessing. Start scaling.
        </p>
        <div className="flex flex-col gap-3">
          <button
            onClick={onOpenSignup}
            className="w-full px-8 py-3 bg-coal text-cream text-base font-medium rounded-lg transition-all duration-200 hover:opacity-90"
          >
            Start free in 5 seconds
          </button>
          <button
            onClick={onOpenContact}
            className="w-full px-8 py-3 bg-paper text-ink text-base font-medium rounded-lg border border-ink/20 transition-all duration-200 hover:border-ink hover:bg-silver/5"
          >
            Ask us anything
          </button>
        </div>
        <p className="mt-5 text-xs text-slate">1,000 free credits. No card required.</p>
      </div>
    </div>
  );
}
