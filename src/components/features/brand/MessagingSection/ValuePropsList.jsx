"use client";

import { Input } from "@/components/ui";

export default function ValuePropsList({ values = [], onChange }) {
  const handleChange = (index, newValue) => {
    const updated = [...values];
    updated[index] = newValue;
    onChange(updated);
  };

  const handleAdd = () => {
    if (values.length < 5) {
      onChange([...values, ""]);
    }
  };

  const handleRemove = (index) => {
    onChange(values.filter((_, i) => i !== index));
  };

  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
        Value Propositions ({values.length}/5)
      </h4>
      <div className="space-y-2">
        {values.map((value, index) => (
          <div key={index} className="flex gap-2">
            <Input
              value={value}
              onChange={(e) => handleChange(index, e.target.value)}
              placeholder={`Value prop ${index + 1}`}
              className="flex-1"
            />
            <button
              type="button"
              onClick={() => handleRemove(index)}
              className="px-3 py-2 text-slate hover:text-apricot transition-colors"
            >
              ×
            </button>
          </div>
        ))}
        {values.length < 5 && (
          <button
            type="button"
            onClick={handleAdd}
            className="px-4 py-2 text-sm text-slate border-2 border-dashed border-silver/50 rounded-md hover:border-slate/50 hover:text-ink transition-all"
          >
            + Add value prop
          </button>
        )}
      </div>
    </div>
  );
}
