"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui";
import { useEmailAuth } from "@/hooks";
import { PASSWORD_RULE_HINT } from "@/lib/utils/authErrors";

/**
 * The email half of the drawer, revealed only once it is asked for.
 *
 * ⚠️ Calls the shared hook, does not talk to Supabase directly. `useEmailAuth`
 * carries work invisible from here — the emailRedirectTo callback URL, the
 * empty-`identities` check that turns a silent no-op into "email_exists", and
 * the shared error vocabulary. A local `supabase.auth.signUp` would look
 * identical and quietly lose all three.
 *
 * ⚠️ Prefilled from the lead, since they already typed it, but editable: the
 * address used to save their place isn't necessarily the one they want on the
 * account.
 *
 * Focus lands on the field they still have to fill. With the address already
 * in place that's the password, and starting on a filled box would make the
 * reveal feel like it had done nothing.
 *
 * @param {object} props
 * @param {(email?: string) => void} props.onLogin raises the log-in modal in
 *   place, prefilled, for the reader whose address turns out to be taken.
 */
export default function EmailSignupForm({ initialEmail, next, disabled, onSent, onLogin }) {
  const [email, setEmail] = useState(initialEmail || "");
  const [password, setPassword] = useState("");
  const { signUp, loading, error } = useEmailAuth();
  // Tied to the field with aria-describedby so the rules are read out on focus
  // rather than being a line of grey text a screen reader never reaches.
  const hintId = useId();

  const busy = loading || disabled;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    const result = await signUp(email, password, next);
    // Only a confirmation actually sent moves the drawer on. A failed signup
    // leaves the fields up with the reason under them.
    if (result?.needsConfirmation) onSent(email);
  };

  // ⚠️ The gap is sized for the focus ring, not the boxes: `Input` focuses with
  // `ring-2`, a box-shadow painted 2px outside each field, so a 10px gap leaves
  // only 6px of real space and reads as the highlight touching the box above
  // it. 12px keeps them apart.
  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        disabled={busy}
        autoComplete="email"
        autoFocus={!initialEmail}
      />
      <div>
        <Input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
          autoComplete="new-password"
          autoFocus={Boolean(initialEmail)}
          aria-describedby={hintId}
        />
        {/* ⚠️ Stated before it's enforced: two of the three rules are knowable
            in advance, so making someone submit to discover them is a round
            trip we chose to charge them. The third (breach reuse) can't be
            printed as a rule, which is why the error path still has work to do. */}
        <p id={hintId} className="mt-1.5 text-xs text-slate">
          {PASSWORD_RULE_HINT}
        </p>
      </div>
      <button
        type="submit"
        disabled={busy || !email || !password}
        className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? "Creating account..." : "Create account"}
      </button>

      {/* The failure sits under the button that produced it, never above the
          fields, so the reason and the control are never separated. */}
      {error && (
        <div className="pt-1">
          <p className="text-sm text-apricot">{error.message}</p>
          {/* ⚠️ The way out appears only when it's the answer, bound to the
              errors it actually resolves rather than shown to everyone in
              advance — "An account with this email already exists" with no way
              out beneath it would be a dead end.

              ⚠️ Two codes, one dead end: GoTrue reports a taken address as
              `email_exists` while email confirmation is on and
              `user_already_exists` when it's off, and that setting lives in the
              Supabase dashboard rather than in this repo, so binding the way
              out to only one of them means a toggle nobody deployed can remove it.

              ⚠️ A button, not a link: it opens the log-in modal here, over the
              report, carrying the address they just typed, rather than
              navigating the reader away from the analysis they came for. */}
          {(error.code === "email_exists" || error.code === "user_already_exists") && (
            <button
              type="button"
              onClick={() => onLogin(email)}
              className="mt-1 inline-block text-sm font-medium text-ink hover:underline"
            >
              Log in instead
            </button>
          )}
        </div>
      )}
    </form>
  );
}
