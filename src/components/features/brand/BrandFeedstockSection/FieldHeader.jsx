"use client";

export default function FieldHeader({ title, right, action = null }) {
  return (
    <div className="flex items-baseline justify-between mb-2">
      <div className="flex items-center gap-1">
        <h4 className="text-sm font-medium text-ink">{title}</h4>
        {action}
      </div>
      {right}
    </div>
  );
}
