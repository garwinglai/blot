import { APPLY } from "@/content/apply";

/** The three keys, in the order they are read. Matches the API's field names. */
const BOXES = [
  { key: "isUsBased", label: APPLY.form.confirms.us },
  { key: "isProductBusiness", label: APPLY.form.confirms.product },
  { key: "consentsCaseStudy", label: APPLY.form.confirms.caseStudy },
];

/**
 * The two eligibility gates and the case-study consent, as three required boxes.
 *
 * ⚠️ Three boxes, not one "I agree to the terms": each is a separate claim,
 * stored in its own column, so which one was ticked stays provable later.
 *
 * ⚠️ The case-study box is unchecked by default. It is consent to publish
 * someone's business results, and a pre-ticked box is not consent.
 *
 * ⚠️ The whole row is the hit target, not just the checkbox: a 16px box is an
 * easy miss on a phone, right before the submit button. The <label> wrapping
 * both is what makes the text clickable.
 */
export default function ApplyConfirmations({ values, onToggle, disabled }) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Confirm you are eligible and agree to the case study</legend>

      {BOXES.map(({ key, label }) => (
        <label
          key={key}
          className="flex cursor-pointer items-start gap-3 rounded-md border border-silver/40 px-3 py-2.5 transition-colors hover:border-silver"
        >
          <input
            type="checkbox"
            checked={values[key]}
            onChange={() => onToggle(key)}
            disabled={disabled}
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-plum disabled:cursor-not-allowed"
          />
          <span className="text-sm leading-snug text-slate">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
