"use client";

/**
 * A radio group. Options only, no explanations.
 *
 * ⚠️ THE OPTION HINTS ARE GONE FROM THE UI ON PURPOSE, AND THEY STILL EXIST IN
 * THE DATA. These are Meta's own objective names shown to people who already run
 * Meta ads — telling them that Sales means "people buy on my website" is
 * explaining the basics at somebody who has been buying traffic for three years,
 * which is the fastest way to read like a toy. OBJECTIVE_OPTIONS keeps `hint`
 * because the AD CRITIQUE PROMPT uses it to state the job in words, where the
 * reader is a model rather than an owner.
 *
 * ⚠️ A DROPDOWN WOULD HAVE BEEN SMALLER AND WORSE. The objective decides what
 * "good" means in every analysis under it — an awareness ad judged as a sales ad
 * gets told off for a missing price it was never meant to carry — so this is the
 * one field where a wrong answer quietly ruins the output. Six visible options
 * are answered correctly more often than six hidden behind a collapsed select.
 *
 * ⚠️ NOTHING IS PRE-SELECTED. A default here is a guess about somebody's business
 * that they will not notice we made, and "Sales" pre-filled is exactly the guess
 * that reads a lead-gen campaign as ecommerce. Better to make them answer.
 */
export default function ChoiceGroup({ label, options, value, onChange, columns = 2 }) {
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-slate">{label}</legend>

      <div className={`mt-3 grid gap-2 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              className={`cursor-pointer rounded-lg border px-4 py-3 transition-colors ${
                selected ? "border-plum bg-plum/10" : "border-slate/70 hover:border-slate"
              }`}
            >
              <input
                type="radio"
                name={label}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                // Visually hidden rather than display:none — a hidden input is
                // skipped by keyboard navigation, so the whole group would become
                // unreachable without a mouse.
                className="sr-only"
              />
              <span className="block text-sm font-medium text-ink">{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
