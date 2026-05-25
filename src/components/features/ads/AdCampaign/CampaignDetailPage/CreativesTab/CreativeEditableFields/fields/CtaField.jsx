"use client";

import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";

// Meta CTA button enum — kept in sync with singleAdSchema's META_CTAS.
const META_CTAS = [
  "SHOP_NOW", "LEARN_MORE", "SIGN_UP", "GET_OFFER", "ORDER_NOW",
  "BOOK_NOW", "DOWNLOAD", "SUBSCRIBE", "CONTACT_US", "APPLY_NOW",
  "GET_QUOTE", "WATCH_MORE", "SEE_MORE", "GET_STARTED",
];

const PRETTY = (s) =>
  s.split("_").map((w) => w[0] + w.slice(1).toLowerCase()).join(" ");

export default function CtaField({ planId, adIndex, creative, onSaved }) {
  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "cta",
    currentValue: creative.cta || "",
    onSaved,
  });

  return (
    <FieldShell label="CTA" saving={saving} error={error}>
      <select
        value={value || ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="w-full text-[13px] px-3 py-2 rounded-md border border-slate/25 bg-white focus:outline-none focus:ring-2 focus:ring-plum/30"
      >
        <option value="">Pick a CTA…</option>
        {META_CTAS.map((c) => (
          <option key={c} value={c}>{PRETTY(c)}</option>
        ))}
      </select>
    </FieldShell>
  );
}
