import SummaryStats from "./SummaryStats";

const RUNG_LABELS = {
  beat_break_even: "Beat break-even",
  shipped: "Shipped a campaign",
  analyzed: "Analyzed two campaigns",
  repeat_use: "Built a second plan",
  tenure: "90 days in",
};

const date = (iso) => (iso ? new Date(iso).toLocaleDateString() : "—");
const stars = (n) => "★".repeat(n || 0) + "☆".repeat(5 - (n || 0));

/**
 * Every testimonial collected in-app, and everyone who was asked and hasn't
 * answered.
 *
 * The consent column is the one to read for outreach. Anyone marked "Yes" can
 * be quoted by name on the site, and is also the warm list for a G2 review or
 * a case study — they've already said they'll go public.
 *
 * Reminder for whoever publishes these: every quote here is credit-rewarded,
 * so it carries an FTC disclosure obligation wherever it appears.
 */
export default function TestimonialsDashboard({ testimonials }) {
  const submitted = testimonials.filter((t) => t.submitted_at);
  const pending = testimonials.filter((t) => !t.submitted_at);
  const rated = submitted.filter((t) => t.rating);
  const avgRating = rated.length
    ? rated.reduce((sum, t) => sum + t.rating, 0) / rated.length
    : null;

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl text-ink mb-1">Testimonials</h1>
      <p className="text-sm text-slate mb-6">
        Collected in-app and rewarded with credits. These are ours to use. G2 and
        Capterra reviews live on their platforms and never appear here.
      </p>

      <SummaryStats
        prompted={testimonials.length}
        submitted={submitted.length}
        avgRating={avgRating}
        consented={submitted.filter((t) => t.consent_public).length}
      />

      {submitted.length === 0 ? (
        <div className="rounded-xl border border-slate/20 px-4 py-8 text-center text-sm text-slate">
          {testimonials.length === 0
            ? "Nobody has been asked yet. Check the ladder in reviewPromptEligibility.js."
            : "Asked, but nobody has answered yet."}
        </div>
      ) : (
        <table className="w-full text-sm mb-10">
          <thead className="text-xs text-slate border-b border-slate/20">
            <tr>
              <th className="text-left px-3 py-2 font-normal">Rating</th>
              <th className="text-left px-3 py-2 font-normal">What they said</th>
              <th className="text-left px-3 py-2 font-normal">Who</th>
              <th className="text-left px-3 py-2 font-normal">Name OK</th>
              <th className="text-left px-3 py-2 font-normal">Fired on</th>
              <th className="text-left px-3 py-2 font-normal">Date</th>
            </tr>
          </thead>
          <tbody>
            {submitted.map((t) => (
              <tr key={t.id} className="border-b border-slate/10 align-top">
                <td className="px-3 py-3 text-amber-500 whitespace-nowrap">{stars(t.rating)}</td>
                <td className="px-3 py-3 text-ink max-w-md">{t.body || "—"}</td>
                <td className="px-3 py-3 text-slate">{t.email}</td>
                <td className="px-3 py-3">
                  {t.consent_public ? (
                    <span className="text-emerald-600">Yes</span>
                  ) : (
                    <span className="text-slate/50">No</span>
                  )}
                </td>
                <td className="px-3 py-3 text-slate text-xs">
                  {RUNG_LABELS[t.trigger_reason] || t.trigger_reason || "—"}
                </td>
                <td className="px-3 py-3 text-slate text-xs whitespace-nowrap">
                  {date(t.submitted_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pending.length > 0 && (
        <>
          <h2 className="text-sm text-ink mb-2">Asked, no answer yet</h2>
          <table className="w-full text-sm">
            <thead className="text-xs text-slate border-b border-slate/20">
              <tr>
                <th className="text-left px-3 py-2 font-normal">Who</th>
                <th className="text-left px-3 py-2 font-normal">Fired on</th>
                <th className="text-left px-3 py-2 font-normal">First asked</th>
                <th className="text-left px-3 py-2 font-normal">Dismissed</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((t) => (
                <tr key={t.id} className="border-b border-slate/10">
                  <td className="px-3 py-2 text-slate">{t.email}</td>
                  <td className="px-3 py-2 text-slate text-xs">
                    {RUNG_LABELS[t.trigger_reason] || t.trigger_reason || "—"}
                  </td>
                  <td className="px-3 py-2 text-slate text-xs">{date(t.first_prompted_at)}</td>
                  <td className="px-3 py-2 text-slate text-xs">
                    {t.dismiss_count > 0 ? `${t.dismiss_count}x` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
