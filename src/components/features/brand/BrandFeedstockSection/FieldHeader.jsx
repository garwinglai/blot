"use client";

export default function FieldHeader({ title, right }) {
  return (
    <div className="flex items-baseline justify-between mb-2">
      <h4 className="text-sm font-medium text-ink">{title}</h4>
      {right}
    </div>
  );
}
