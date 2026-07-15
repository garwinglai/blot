export default function Button({
  children,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  className = "",
  type = "button",
  onClick,
  ...props
}) {
  const baseStyles = "inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors rounded-md";

  const variants = {
    primary: "bg-plum text-cream hover:bg-plum/90 disabled:bg-plum/50",
    secondary: "bg-coal text-cream hover:bg-coal/80 disabled:bg-coal/50",
    muted: "bg-grape text-cream hover:bg-grape/90 disabled:bg-grape/30 disabled:text-cream/50",
    outline:
      "border-2 border-ink text-ink hover:bg-coal hover:text-cream disabled:border-ink/50 disabled:text-ink/50",
    "outline-plum":
      "border border-plum/40 text-plum hover:bg-plum/10 disabled:opacity-50 disabled:hover:bg-transparent",
    "outline-apricot":
      "border border-apricot/40 text-apricot hover:bg-apricot/10 disabled:opacity-50 disabled:hover:bg-transparent",
    ghost: "text-ink hover:bg-coal/10 disabled:text-ink/50",
    danger: "border-2 border-apricot text-apricot hover:bg-apricot hover:text-cream disabled:bg-apricot/50",
    "danger-solid": "bg-apricot text-cream hover:bg-apricot/90 disabled:bg-apricot/50",
  };

  const sizes = {
    sm: "px-3 py-1.5 text-sm",
    md: "px-4 py-2 text-base",
    lg: "px-6 py-3 text-lg",
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className} disabled:cursor-not-allowed`}
      {...props}
    >
      {loading ? (
        <span className="inline-flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
          {children}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
