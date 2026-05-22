"use client";

import ChipInput from "./ChipInput";
import FieldHeader from "./FieldHeader";

export default function UseCasesField({ items = [], onChange }) {
  return (
    <div>
      <FieldHeader
        title="Use cases"
        description="The situations your product is used in. Auto-derives from product copy + reviews when available."
      />
      <ChipInput
        items={items}
        onChange={onChange}
        placeholder="e.g. morning skincare routine"
        maxItems={15}
        emptyHint="Helps Blot pick lifestyle angles for ad creative."
      />
    </div>
  );
}
