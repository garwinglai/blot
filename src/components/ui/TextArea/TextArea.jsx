/**
 * TextArea component matching Input component styling
 * @param {string} label - Optional label above textarea
 * @param {string} error - Error message to display
 * @param {string} className - Additional classes
 * @param {number} rows - Number of visible text rows (default: 3)
 */
export default function TextArea({ label, error, invalid = false, className = "", rows = 3, ...props }) {
  const showInvalid = !!error || invalid;
  return (
    <div className="w-full">
      {label && <label className="block text-sm font-medium text-slate mb-1">{label}</label>}
      <textarea
        rows={rows}
        className={`w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed resize-none ${
          showInvalid ? "border-apricot focus:ring-apricot" : ""
        } ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-sm text-apricot">{error}</p>}
    </div>
  );
}
