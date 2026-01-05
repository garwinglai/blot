"use client";

import { Input } from "@/components/ui";

export default function TaglineInput({ value, onChange }) {
  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
        Tagline
      </h4>
      <Input
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Your brand's tagline or slogan"
      />
    </div>
  );
}
