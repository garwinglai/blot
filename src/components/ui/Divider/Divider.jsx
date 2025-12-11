/**
 * Divider with optional text label
 * Used in forms, modals, and sections to separate content
 */
export default function Divider({ label = "or", className = "" }) {
  return (
    <div className={`flex items-center gap-4 my-6 ${className}`}>
      <div className="flex-1 h-px bg-silver/30" />
      {label && <span className="text-xs text-slate/70">{label}</span>}
      <div className="flex-1 h-px bg-silver/30" />
    </div>
  );
}
