/**
 * Empty state component for when there's no data to display
 * @param {ReactNode} icon - Optional icon element
 * @param {string} title - Main empty state message
 * @param {string} description - Optional secondary text
 * @param {ReactNode} action - Optional action button/element
 * @param {string} className - Additional classes
 */
export default function EmptyState({ icon, title, description, action, className = "" }) {
  return (
    <div className={`flex flex-col items-center justify-center py-12 text-center ${className}`}>
      {icon && <div className="mb-4 text-slate/40">{icon}</div>}
      <h3 className="text-lg font-medium text-ink">{title}</h3>
      {description && <p className="mt-1 text-sm text-slate max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
