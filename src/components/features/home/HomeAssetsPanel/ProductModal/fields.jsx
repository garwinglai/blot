"use client";

import { NumpadInput } from "@/components/ui";

const BOX =
  "w-full px-3 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors";

export function Field({ label, hint, required, children }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-medium text-ink/80 mb-1">
        {label}{required && <span className="text-apricot ml-0.5">*</span>}
      </span>
      {children}
      {hint && <span className="block text-[10px] text-slate mt-0.5">{hint}</span>}
    </label>
  );
}

export function TextField({ value, onChange, ...rest }) {
  return <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className={BOX} {...rest} />;
}

export function MoneyInput({ value, onChange, placeholder }) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-slate pointer-events-none">$</span>
      <NumpadInput
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`${BOX} pl-6`}
      />
    </div>
  );
}

export function PercentInput({ value, onChange, placeholder }) {
  return (
    <div className="relative">
      <NumpadInput
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        decimal={false}
        max={100}
        className={`${BOX} pr-6`}
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-slate pointer-events-none">%</span>
    </div>
  );
}

export function SelectField({ value, onChange, options }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={BOX}>
      <option value="">—</option>
      {options.map((t) => (
        <option key={t.value} value={t.value}>{t.label}</option>
      ))}
    </select>
  );
}

export function TextAreaField({ value, onChange, ...rest }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${BOX} resize-y`}
      {...rest}
    />
  );
}
