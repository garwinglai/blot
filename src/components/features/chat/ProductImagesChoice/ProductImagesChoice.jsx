"use client";

import { ChoiceList, ChoiceRow } from "@/components/features/chat/ChoiceList";

const OPTIONS = [
  {
    id: "no_images",
    title: "No product images",
    description: "I'll add them later or don't have any",
    sendValue: "I have no product images",
  },
];

export default function ProductImagesChoice({ onSelect, disabled }) {
  return (
    <ChoiceList label="Product images">
      {OPTIONS.map((opt) => (
        <ChoiceRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          disabled={disabled}
          onSelect={() => onSelect?.(opt.sendValue)}
        />
      ))}
    </ChoiceList>
  );
}
