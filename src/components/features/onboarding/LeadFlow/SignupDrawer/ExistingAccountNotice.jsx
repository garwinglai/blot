"use client";

/**
 * "That Google account is already ours."
 *
 * ⚠️ IT IS AN ALERT WITH A WAY OUT, NOT A REDIRECT. The obvious version of this
 * guard signs the person into the account we found and says nothing, which is
 * the bug it was written to fix. The second-most obvious version bounces them
 * straight into the log-in modal — also wrong, because it decides for them: the
 * reader may have been deliberately opening a SECOND account (a new business, a
 * work address next to a personal one) and picked the wrong Google account by
 * reflex. Both intentions are legitimate, so both doors stay open and the reader
 * chooses.
 *
 * ⚠️ IT NAMES THE ADDRESS. "An account already exists" without saying which one
 * is unanswerable when the reader has three Google accounts, and the address is
 * the only part of this they can act on. It comes back from /auth/callback,
 * because Google's account chooser is the only place that knew which one they
 * picked and this page never saw it.
 *
 * ⚠️ APRICOT, NOT RED, AND NOT A DIALOG. Nothing has gone wrong and nothing has
 * been lost. They are one click from either destination.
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
