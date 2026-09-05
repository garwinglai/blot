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
 * ⚠️ THREE BOXES, NOT ONE "I AGREE TO THE TERMS". They are three different
 * claims about three different things, and each is stored in its own column with
 * its own CHECK constraint (see the migration). A single box would collapse them
 * into one unfalsifiable assertion, which is worth nothing later when a winner
 * turns out to be a Canadian agency that never wanted to be written about.
 *
 * ⚠️ THE CASE-STUDY BOX IS UNCHECKED BY DEFAULT AND ALWAYS WILL BE. It is
 * consent to publish somebody's business results, and a pre-ticked box is not
 * consent in any jurisdiction that has thought about it. Nothing here is
 * pre-ticked, so the same is true of all three by construction.
 *
 * ⚠️ THE WHOLE ROW IS THE HIT TARGET. A 16px checkbox is a miss on a phone, and a
 * miss on the last control before the submit button is an abandoned application.
 * The <label> wrapping both is what makes the text clickable.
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
