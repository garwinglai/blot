"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { validName, validEmail, validPhone, readAttribution } from "@/lib/giveaway/applicationFields";
import { APPLY, ARR_BRACKETS } from "@/content/apply";
import ApplySelect from "./ApplySelect";
import ApplyConfirmations from "./ApplyConfirmations";
import ApplySuccess from "./ApplySuccess";

const EMPTY = {
  firstName: "", lastName: "", email: "", phone: "", websiteUrl: "", currentArr: "",
  isUsBased: false, isProductBusiness: false, consentsCaseStudy: false,
};

/**
 * ⚠️ THE SAME RULES THE API APPLIES, imported from the same module rather than
 * rewritten here. See lib/giveaway/applicationFields for why that matters.
 * Returns the first problem, so the reader fixes one thing at a time instead of
 * being handed six red fields at once.
 */
function firstProblem(v) {
  if (!validName(v.firstName)) return "Enter your first name.";
  if (!validName(v.lastName)) return "Enter your last name.";
  if (!validEmail(v.email)) return "That email address doesn't look right.";
  if (!validPhone(v.phone)) return "Enter a phone number we can reach you on.";
  if (!isWebUrl(normalizeWebUrl(v.websiteUrl.trim()))) return "Enter your website, like acme.com.";
  if (!v.currentArr) return "Pick your revenue range.";
  if (!v.isUsBased || !v.isProductBusiness || !v.consentsCaseStudy)
    return "Tick all three boxes to apply. They are the terms of the offer.";
  return null;
}

/**
 * The application form.
 *
 * ⚠️ THE BUTTON IS NEVER DISABLED BY VALIDATION, ONLY BY THE REQUEST IN FLIGHT.
 * A greyed-out submit on a nine-field form is the worst pattern on the web: it
 * tells someone they are wrong without telling them where, and they hunt. It
 * stays live, and pressing it shows the one sentence that says what to fix.
 */
export default function ApplyForm() {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const toggle = (key) => setValues((v) => ({ ...v, [key]: !v[key] }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = firstProblem(values);
    if (problem) return setError(problem);

    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/giveaway/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The touch the browser is holding right now. This is the only
        // measurement this page gets, so it rides along with the application
        // rather than being reconstructed from a cookie later.
        body: JSON.stringify({ ...values, source: readAttribution(window.location.search) }),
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

  return (
    // ⚠️ scroll-mt-8 OR THE HERO'S ANCHOR LANDS WITH THE HEADING TOUCHING THE TOP
    // EDGE. The section is the jump target for "Apply now" above it.
    <section id="apply-form" className="scroll-mt-8 border-t border-silver/25 py-14">
      <h2 className="text-2xl font-bold tracking-tight text-ink">{APPLY.form.title}</h2>
      <p className="mt-2 text-[15px] text-slate">{APPLY.form.sub}</p>

      <div className="mt-7 rounded-lg border border-silver/40 bg-card p-5 sm:p-7">
        {done ? (
          <ApplySuccess />
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* ⚠️ NO aria-label ON THESE ANY MORE, AND THAT IS THE FIX LANDING
                RATHER THAN BEING LOST. They carried one while ui/Input rendered
                its <label> unbound, which made the labels invisible to a screen
                reader. The primitive now binds label to input by id, so it names
                the field itself — and an aria-label on top would OVERRIDE that
                <label> as the accessible name, quietly re-creating two sources of
                truth for one string. */}
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={APPLY.form.fields.firstName} value={values.firstName} onChange={set("firstName")} disabled={sending} autoComplete="given-name" />
              <Input label={APPLY.form.fields.lastName} value={values.lastName} onChange={set("lastName")} disabled={sending} autoComplete="family-name" />
            </div>

            <Input label={APPLY.form.fields.email} type="email" value={values.email} onChange={set("email")} disabled={sending} autoComplete="email" />
            {/* type="tel" is what opens the number pad on a phone. */}
            <Input label={APPLY.form.fields.phone} type="tel" value={values.phone} onChange={set("phone")} disabled={sending} autoComplete="tel" />
            {/* ⚠️ NOT type="url". That makes the browser demand a scheme and
                reject "acme.com" before normalizeWebUrl ever sees it, and
                normalizeWebUrl exists precisely so a bare domain works. */}
            <Input label={APPLY.form.fields.website} value={values.websiteUrl} onChange={set("websiteUrl")} disabled={sending} placeholder="acme.com" autoComplete="url" />

            <ApplySelect
              label={APPLY.form.fields.arr}
              value={values.currentArr}
              onChange={set("currentArr")}
              options={ARR_BRACKETS}
              placeholder="Select a range"
              disabled={sending}
            />

            <div className="pt-1">
              <ApplyConfirmations values={values} onToggle={toggle} disabled={sending} />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-md bg-plum px-4 py-3 text-base font-medium text-on-plum transition-colors hover:bg-plum/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? APPLY.form.submitting : APPLY.form.submit}
            </button>

            {/* aria-live so the message is announced rather than silently
                appearing under a button somebody just pressed. */}
            {error && (
              <p role="alert" className="text-center text-sm text-apricot">
                {error}
              </p>
            )}

            <p className="text-center text-xs text-slate">{APPLY.form.fine}</p>
          </form>
        )}
      </div>
    </section>
  );
}
