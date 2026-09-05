import { APPLY } from "@/content/apply";

/**
 * What replaces the form once it has been sent.
 *
 * ⚠️ IT REPLACES THE FORM RATHER THAN SITTING ABOVE IT. A success message with a
 * still-editable form under it invites a second submission, which is how one
 * applicant becomes four rows and a confused inbox. The form is gone because the
 * job is done.
 *
 * ⚠️ A DUPLICATE GETS THIS EXACT SCREEN, deliberately, and the route is what
 * decides that (it returns ok on a unique violation without writing or mailing
 * anything). Someone who applied last week and forgot, or who double-tapped on a
 * slow connection, has done nothing wrong and telling them off for it is a worse
 * experience than a silently ignored second copy.
 *
 * ⚠️ NO CONFETTI, NO CHECKMARK ANIMATION. They applied for money, they have not
 * won anything, and celebrating at them here sets up the disappointment.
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
