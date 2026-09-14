"use client";

/**
 * "That Google account is already ours."
 *
 * ⚠️ An alert with a way out, not a redirect. Signing the person straight into
 * the account we found would say nothing; bouncing them into log-in decides
 * for them. The reader may be deliberately opening a second account (a new
 * business, a work address next to a personal one) and picked the wrong
 * Google account by reflex, so both doors stay open and the reader chooses.
 *
 * ⚠️ It names the address. "An account already exists" without saying which
 * one is unanswerable when the reader has three Google accounts. It comes
 * back from /auth/callback, the only place that knows which account they
 * picked.
 *
 * ⚠️ Lives in features/auth, not next to either form that uses it: both
 * signup surfaces (/start's drawer and /signup) hit the same refusal and
 * share this rather than each keeping a near-copy.
 *
 * ⚠️ Apricot, not red, and not a dialog. Nothing has gone wrong and nothing
 * has been lost. They are one click from either destination.
 */
export default function ExistingAccountNotice({ email, onLogin }) {
  // No margin of its own: it sits in a slot the caller positions, and a margin
  // here would stack with that slot's.
  return (
    <div
      role="alert"
      className="rounded-md border border-apricot/30 bg-apricot/10 px-4 py-3 text-[13.5px] leading-relaxed text-ink"
    >
      <p>
        {email ? (
          <>
            <span className="font-medium">{email}</span> already has a Blot account.
          </>
        ) : (
          "That Google account already has a Blot account."
        )}
      </p>
      <button
        type="button"
        onClick={() => onLogin(email)}
        className="mt-1 font-medium text-ink underline underline-offset-2 hover:opacity-80"
      >
        Log in with this email
      </button>
      {/* The other half of the choice, said plainly rather than left to be
          inferred from the buttons underneath. */}
      <p className="mt-1 text-slate">Or sign up below with a different email.</p>
    </div>
  );
}
