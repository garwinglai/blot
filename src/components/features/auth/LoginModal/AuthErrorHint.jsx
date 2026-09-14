"use client";

import Link from "next/link";

/**
 * The line under a failed sign-in that says what to do about it.
 *
 * ⚠️ Part of the error, not a second place to look. Someone reading a red
 * line about their email does not go hunting the foot of the modal for a way
 * out; it has to be attached to the thing that blocked them.
 *
 * ⚠️ Shared by both error sources on purpose. A typed password and a Google
 * button that bounced off /auth/callback are the same dead end for the
 * reader, so they get the same sentence.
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
