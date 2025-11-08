export default function AutoResizeTextarea({
  label,
  value,
  onChange,
  placeholder,
  className = "",
}) {
  const handleInput = (e) => {
    e.target.style.height = "auto";
    e.target.style.height = e.target.scrollHeight + "px";
    onChange?.(e);
  };

  return (
    <div>
      {label && (
        <label className="block text-sm font-light text-neutral-dark mb-2">
          {label}
        </label>
      )}
      <textarea
        value={value}
        onChange={onChange}
        onInput={handleInput}
        placeholder={placeholder}
        rows="1"
        className={`w-full px-4 py-3 border border-neutral-dark/10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white/80 font-light transition-all duration-300 resize-none overflow-hidden ${className}`}
      />
    </div>
  );
}
