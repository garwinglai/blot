"use client";

import ChipInput from "./ChipInput";
import FieldHeader from "./FieldHeader";

export default function UseCasesField({ items = [], onChange }) {
  return (
    <div>
      <FieldHeader title="Use cases" />
      <ChipInput
        items={items}
        onChange={onChange}
        placeholder="e.g. morning skincare routine"
        maxItems={15}
      />
    </div>
  );
}
