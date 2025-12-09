import { CONFIG } from "@/content";

export default function CTA({ onOpenWaitlist }) {
  return (
    <section className="pt-8 pb-24 px-6 bg-paper">
      <div className="max-w-2xl mx-auto text-center">
        <p className="text-slate text-sm mb-4">
          Join the waitlist for updates and free {CONFIG.phase}.
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={onOpenWaitlist}
            className="px-8 py-3 bg-ink text-paper text-lg font-medium rounded-lg transition-all duration-200 hover:opacity-90"
          >
            Join Waitlist
          </button>
          <a
            href={`mailto:${CONFIG.email}`}
            className="px-8 py-3 bg-paper text-ink text-lg font-medium rounded-lg border border-ink transition-all duration-200 hover:bg-silver/5"
          >
            Contact Us
          </a>
        </div>
      </div>
    </section>
  );
}
