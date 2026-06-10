"use client";

import { ChoiceList, ChoiceRow } from "@/components/features/chat/ChoiceList";

const OPTIONS = [
  {
    id: "fresh",
    title: "Fresh",
    description: "Never run ads or want to start from scratch",
    sendValue: "Fresh",
  },
  {
    id: "lookalike",
    title: "Lookalike",
    description: "I have existing audience data to target",
    sendValue: "Lookalike",
    comingSoon: true,
  },
];

export default function AudienceTypeChoice({ onSelect, disabled }) {
  return (
    <ChoiceList label="Choose audience type">
      {OPTIONS.map((opt) => (
        <ChoiceRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          disabled={opt.comingSoon || disabled}
          onSelect={() => onSelect?.(opt.sendValue)}
          trailing={
            opt.comingSoon ? (
              <span className="text-[11px] text-slate/50 uppercase tracking-wide">
                Coming soon
              </span>
            ) : null
          }
        />
      ))}
    </ChoiceList>
  );
}
