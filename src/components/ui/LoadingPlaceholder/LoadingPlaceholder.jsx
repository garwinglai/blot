/**
 * Consistent loading placeholder for lazy-loaded sections
 * @param {string} text - Loading message (default: "Loading...")
 * @param {string} className - Additional classes
 */
export default function LoadingPlaceholder({ text = "Loading...", className = "" }) {
  return (
    <div className={`py-8 text-slate text-center ${className}`}>
      {text}
    </div>
  );
}
