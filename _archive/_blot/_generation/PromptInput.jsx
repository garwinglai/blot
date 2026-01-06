"use client";

import { TextArea } from "@/components/ui";

/**
 * Text input for ad generation prompt
 */
export default function PromptInput({ value, onChange, disabled }) {
  return (
    <TextArea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Describe your ad... e.g., 'Summer sale banner with tropical vibes and bold typography'"
      rows={4}
      disabled={disabled}
      className="resize-none"
    />
  );
}
