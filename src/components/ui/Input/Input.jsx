export default function Input({ label, error, invalid = false, className = "", type = "text", ...props }) {
  const showInvalid = !!error || invalid;
  return (
    <div className="w-full">
      {label && <label className="block text-sm font-medium text-slate mb-1">{label}</label>}
      <input
        type={type}
        className={`w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed ${
          showInvalid ? "border-apricot focus:ring-apricot" : ""
        } ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-sm text-apricot">{error}</p>}
    </div>
  );
}
