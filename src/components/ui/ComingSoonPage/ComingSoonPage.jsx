/**
 * Placeholder page for features that are coming soon
 * @param {string} title - Feature name
 * @param {string} className - Additional classes
 */
export default function ComingSoonPage({ title, className = "" }) {
  return (
    <div className={`flex items-center justify-center h-full ${className}`}>
      <p className="text-slate">{title} - Coming soon</p>
    </div>
  );
}
