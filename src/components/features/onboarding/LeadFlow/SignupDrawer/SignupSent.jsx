/**
 * The email path's dead end, and it takes over the whole drawer.
 *
 * ⚠️ THE FORM GOES AWAY ENTIRELY. Leaving the fields up under a confirmation
 * message invites a second submit, which returns "email_exists" and reads as a
 * failure to someone who just succeeded. There is exactly one thing left to do
 * and it is not on this screen, so nothing on this screen should look actionable.
 *
 * ⚠️ IT NAMES THE ADDRESS. "Check your email" with no address beside it is
 * unanswerable when the confirmation does not arrive: the reader cannot tell a
 * slow send from a typo. Printing what we sent to makes a typo self-evident.
 */
export default function SignupSent({ email }) {
  return (
    <div>
      <h2 className="text-[20px] font-bold leading-tight tracking-tight text-ink">
        Check your email
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-slate">
        We sent a link to <span className="font-medium text-ink">{email}</span> to
        confirm the address. Open it to finish creating your account.
      </p>
      <p className="mt-4 text-[15px] leading-relaxed text-slate">
        Your report and brand kit are saved. They will be waiting when you get back.
      </p>
    </div>
  );
}
