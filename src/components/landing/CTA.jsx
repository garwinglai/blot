export default function CTA({ onOpenWaitlist }) {
  return (
    <section className="py-32 px-6 bg-paper">
      <div className="max-w-2xl mx-auto text-center">
        <h2 className="text-5xl font-bold text-ink mb-6">
          Let's grow.
        </h2>
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={onOpenWaitlist}
            className="px-8 py-3 bg-ink text-paper text-lg font-medium rounded-lg transition-all duration-200 hover:opacity-90"
          >
            Join Waitlist
          </button>
          <a
            href="mailto:team@blot.dev"
            className="px-8 py-3 bg-paper text-ink text-lg font-medium rounded-lg border border-ink transition-all duration-200 hover:bg-sketch/5"
          >
            Contact Us
          </a>
        </div>
      </div>
    </section>
  );
}
