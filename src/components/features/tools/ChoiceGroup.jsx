"use client";

/**
 * A radio group. Options only, no explanations.
 *
 * Option hints are gone from the UI on purpose but stay in OBJECTIVE_OPTIONS:
 * these are Meta's own objective names shown to people who already run Meta
 * ads, so explaining what "Sales" means reads like a toy. The hint still
 * feeds the ad critique prompt, where the reader is a model, not an owner.
 *
 * Not a dropdown: the objective decides what "good" means in every analysis
 * under it, so a wrong answer here quietly ruins the output. Nothing is
 * pre-selected, since a default is a guess about somebody's business they
 * will not notice we made.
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
