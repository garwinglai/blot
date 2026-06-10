"use client";

import { ChoiceList, ChoiceRow } from "@/components/features/chat/ChoiceList";

const OPTIONS = [
  { id: "yes", title: "Yes, continue", description: "Proceed with my budget", sendValue: "Yes" },
  { id: "no", title: "No, suggest alternatives", description: "Show me higher budget options", sendValue: "No, suggest other budget options" },
];

export default function BudgetConfirmChoice({ onSelect, disabled }) {
  return (
    <ChoiceList label="Confirm budget">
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
