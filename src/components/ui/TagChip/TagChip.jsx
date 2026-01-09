"use client";

/**
 * Tag chip with optional delete button
 * @param {string} label - Tag text
 * @param {function} onDelete - Delete handler (if provided, shows X button)
 * @param {string} className - Additional classes
 * @param {string} size - "sm" | "md" (default: "md")
 */
export default function TagChip({
  label,
  onDelete,
  className = "",
  size = "md",
}) {
  const sizes = {
    sm: "px-2 py-0.5 text-xs",
    md: "px-3 py-1 text-sm",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 bg-silver/30 text-ink rounded-md ${sizes[size]} ${className}`}
    >
      {label}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="text-slate hover:text-apricot ml-0.5"
        >
          ×
        </button>
      )}
    </span>
  );
}
