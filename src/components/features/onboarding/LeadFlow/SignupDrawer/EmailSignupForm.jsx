"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui";
import { useEmailAuth } from "@/hooks";
import { PASSWORD_RULE_HINT } from "@/lib/utils/authErrors";

/**
 * The email half of the drawer, revealed only once it is asked for.
 *
 * ⚠️ IT CALLS THE SHARED HOOK, IT DOES NOT TALK TO SUPABASE. `useEmailAuth` is
 * the one place signup is wired, and it carries work that is invisible from here
 * — the emailRedirectTo callback URL, the empty-`identities` check that turns a
 * silent no-op into "email_exists", and the shared error vocabulary. A local
 * `supabase.auth.signUp` would look identical and quietly lose all three.
 *
 * ⚠️ PREFILLED FROM THE LEAD, BECAUSE THEY ALREADY TYPED IT. Asking for the same
 * address twice in one flow is the clearest possible signal that the thing they
 * just spent two minutes with was not paying attention. Editable, not locked:
 * the address they used to save their place is not necessarily the one they want
 * on the account.
 *
 * ⚠️ FOCUS LANDS ON THE FIELD THEY STILL HAVE TO FILL. With the address already
 * in place that is the password, and starting on a filled box would make the
 * reveal feel like it had done nothing.
 */
export default function EmailSignupForm({ initialEmail, next, disabled, onSent }) {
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

  // ⚠️ THE GAP IS SIZED FOR THE FOCUS RING, NOT FOR THE BOXES. `Input` focuses
  // with `ring-2`, which paints 2px OUTSIDE each field, so a 10px gap leaves 6px
  // of real space between a focused field and its neighbour and reads as the
  // highlight touching the box above it. 12px keeps them apart.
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
        {/* ⚠️ STATED BEFORE IT IS ENFORCED. Two of the three rules are knowable
            in advance, so making someone submit to discover them is a round
            trip we chose to charge them. The third (breach reuse) cannot be
            printed as a rule and is why the error path still has work to do. */}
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
          {/* ⚠️ THE WAY OUT APPEARS ONLY WHEN IT IS THE ANSWER. "Already have an
              account?" used to sit under this form permanently, which is one
              more thing to read on a screen whose whole point is two buttons.
              "An account with this email already exists" with no link beneath it
              is a dead end, though, so the link is bound to the one error it
              actually resolves rather than shown to everyone in advance. */}
          {error.code === "email_exists" && (
            <Link
              href={next ? `/?login=1&next=${encodeURIComponent(next)}` : "/?login=1"}
              className="mt-1 inline-block text-sm font-medium text-ink hover:underline"
            >
              Log in instead
            </Link>
          )}
        </div>
      )}
    </form>
  );
}
