"use client";

import Link from "next/link";

/**
 * The line under a failed sign-in that says what to do about it.
 *
 * ⚠️ IT IS PART OF THE ERROR, NOT A SECOND PLACE TO LOOK. "Don't have an
 * account?" already sits at the foot of the modal, and someone reading a red
 * line about their email does not go hunting for it — the way out has to be
 * attached to the thing that blocked them.
 *
 * ⚠️ IT IS SHARED BY BOTH ERROR SOURCES ON PURPOSE. A typed password and a
 * Google button that bounced off /auth/callback are the same dead end for the
 * reader, so they get the same sentence. Splitting them is how the two drift.
 */
export default function AuthErrorHint({ code, signupHref }) {
  if (code === "oauth_user") {
    return <span className="mt-1 block text-slate">Use the Google button below to sign in.</span>;
  }

  if (code === "email_not_found") {
    return (
      <span className="mt-1 block text-slate">
        <Link href={signupHref} className="font-medium text-ink underline">
          Sign up
        </Link>{" "}
        to create one.
      </span>
    );
  }

  return null;
}
