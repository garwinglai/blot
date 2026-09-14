/**
 * The email path's end state. It replaces the whole drawer.
 *
 * The form is gone on purpose. A second submit returns "email_exists", which
 * reads as a failure to someone who just succeeded.
 *
 * It names the address so a typo is visible when the confirmation never arrives.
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
