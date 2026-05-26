"use client";

import ChipInput from "./ChipInput";
import FieldHeader from "./FieldHeader";

export default function PainPointsField({ items = [], onChange }) {
  return (
    <div>
      <FieldHeader title="Pain points" />
      <ChipInput
        items={items}
        onChange={onChange}
        placeholder="e.g. dry skin that flares with fragrance"
        maxItems={15}
      />
    </div>
  );
}
