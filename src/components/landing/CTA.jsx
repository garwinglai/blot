export default function CTA({ onOpenWaitlist }) {
  return (
    <section className="py-24 px-6 bg-paper">
      <div className="max-w-2xl mx-auto text-center">
        <p className="text-slate text-sm leading-relaxed mb-6">
          We're putting the finishing touches on Blot.{" "}
          <span className="text-ink font-medium">Launching January 2026.</span>
          <br className="hidden sm:block" />{" "}
          Join the waitlist for updates and free Early Access.
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={onOpenWaitlist}
            className="px-8 py-3 bg-ink text-paper text-lg font-medium rounded-lg transition-all duration-200 hover:opacity-90"
          >
            Join Waitlist
          </button>
          <a
            href="mailto:team@blot.dev"
            className="px-8 py-3 bg-paper text-ink text-lg font-medium rounded-lg border border-ink transition-all duration-200 hover:bg-silver/5"
          >
            Contact Us
          </a>
        </div>
      </div>
    </section>
  );
}
