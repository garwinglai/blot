"use client";

import { useState } from "react";
import { DONE_FOR_YOU } from "@/content/doneForYou";
import { EMPTY_REQUEST, firstProblem } from "@/lib/doneForYou/requestFields";
import DoneForYouFields from "./DoneForYouFields";

const COPY = DONE_FOR_YOU.form;

/**
 * The request form, shared by the pricing page and Settings > Billing.
 * `initial` pre-fills it (the in-app card passes what the account already knows),
 * and `origin` tells the server which door it came through.
 *
 * ⚠️ The button is only disabled while sending, never by validation. Pressing it
 * shows the one sentence that says what to fix, same as the giveaway form.
 */
export default function DoneForYouForm({ initial, origin = "landing" }) {
  const [values, setValues] = useState({ ...EMPTY_REQUEST, ...initial });
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = firstProblem(values);
    if (problem) return setError(problem);
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/done-for-you", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, origin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="py-6 text-center">
        <p className="text-lg font-semibold text-ink">{COPY.doneTitle}</p>
        <p className="mt-1 text-sm text-slate">{COPY.doneBody}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-slate">{COPY.sub}</p>
      <DoneForYouFields values={values} set={set} disabled={sending} />
      <button
        type="submit"
        disabled={sending}
        className="w-full rounded-md bg-plum px-4 py-3 text-base font-medium text-on-plum transition-colors hover:bg-plum/90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {sending ? COPY.submitting : COPY.submit}
      </button>
      {error ? (
        <p role="alert" className="text-center text-sm text-apricot">
          {error}
        </p>
      ) : null}
    </form>
  );
}
