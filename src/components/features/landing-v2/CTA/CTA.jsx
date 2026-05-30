import { CONFIG } from "@/content";

export default function CTAV2({ onOpenWaitlist }) {
  return (
    <section className="pt-8 pb-24 px-6 bg-paper">
      <div className="max-w-2xl mx-auto text-center">
        <p className="text-slate text-sm mb-4">
          Stop guessing. Start scaling.
        </p>
        <div className="flex items-center justify-center gap-4 flex-wrap">
          <button
            onClick={onOpenWaitlist}
            className="px-8 py-3 bg-coal text-cream text-lg font-medium rounded-lg transition-all duration-200 hover:opacity-90"
          >
            Get early access
          </button>
          <a
            href={`mailto:${CONFIG.email}`}
            className="px-8 py-3 bg-paper text-ink text-lg font-medium rounded-lg border border-ink transition-all duration-200 hover:bg-silver/5"
          >
            Contact us
          </a>
        </div>
      </div>
    </section>
  );
}
