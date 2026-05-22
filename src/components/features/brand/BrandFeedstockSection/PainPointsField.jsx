"use client";

import ChipInput from "./ChipInput";
import FieldHeader from "./FieldHeader";

export default function PainPointsField({ items = [], onChange }) {
  return (
    <div>
      <FieldHeader
        title="Pain points"
        description="The problems your product solves. Best source: customer reviews (the exact words buyers use)."
      />
      <ChipInput
        items={items}
        onChange={onChange}
        placeholder="e.g. dry skin that flares with fragrance"
        maxItems={15}
        emptyHint="Adding pain points helps Blot write creatives that resonate with the actual problem your buyers face."
      />
    </div>
  );
}
