"use client";

const STATUS_CONFIG = {
  todo: { label: "To Do", className: "border-apricot text-apricot" },
  partial: { label: "Partial", className: "border-apricot text-apricot" },
  complete: { label: "Complete", className: "border-plum text-plum" },
};

export default function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.todo;

  return (
    <span
      className={`text-xs px-2 py-0.5 rounded border ${config.className}`}
    >
      {config.label}
    </span>
  );
}
