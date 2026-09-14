import { APPLY } from "@/content/apply";

/**
 * What replaces the form once it has been sent.
 *
 * ⚠️ Replaces the form rather than sitting above it. A still-editable form
 * under a success message invites a second submission.
 *
 * ⚠️ A duplicate gets this exact screen: the route returns ok on a unique
 * violation without writing or mailing anything, so someone who applied
 * already and forgot, or double-tapped on a slow connection, sees success
 * rather than an error.
 *
 * ⚠️ No confetti, no checkmark animation. They applied for money, they have
 * not won anything.
 */
export default function ApplySuccess() {
  return (
    <div
      // The heading moves focus here on mount so a screen reader is told the form
      // it was just in has been replaced. Without it, submitting reads as nothing
      // happening at all.
      role="status"
      className="rounded-lg border border-sage/30 bg-sage/10 px-6 py-10 text-center"
    >
      <h2 className="text-xl font-semibold text-ink">{APPLY.form.success.title}</h2>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-slate">
        {APPLY.form.success.body}
      </p>
    </div>
  );
}
