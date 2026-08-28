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

  // Pairings are contrast-checked in both themes. Two rules to keep:
  //   1. a solid `bg-plum` always takes `text-on-plum`, never a literal cream —
  //      plum brightens in dark and cream stops being legible on it (3.1:1).
  //   2. grape and apricot are LIGHT fills in both themes, so their label is
  //      coal, not cream. Cream on them measured 2.1:1 and 1.8:1.
  const variants = {
    primary: "bg-plum text-on-plum hover:bg-plum/90 disabled:bg-plum/50",
    // Light: a near-black button. Dark: the floating surface tone, because a
    // coal button on a coal page is not a button.
    secondary:
      "bg-coal text-cream hover:bg-coal/80 disabled:bg-coal/50 dark:bg-raised dark:text-ink dark:hover:bg-raised/80 dark:disabled:bg-raised/50",
    muted: "bg-grape text-coal hover:bg-grape/90 disabled:bg-grape/30 disabled:text-coal/50",
    outline:
      "border-2 border-ink text-ink hover:bg-ink hover:text-paper disabled:border-ink/50 disabled:text-ink/50",
    "outline-plum":
      "border border-plum/40 text-plum hover:bg-plum/10 disabled:opacity-50 disabled:hover:bg-transparent",
    "outline-apricot":
      "border border-apricot/40 text-apricot-deep hover:bg-apricot/10 disabled:opacity-50 disabled:hover:bg-transparent",
    ghost: "text-ink hover:bg-ink/10 disabled:text-ink/50",
    danger:
      "border-2 border-apricot text-apricot-deep hover:bg-apricot hover:text-coal disabled:bg-apricot/50",
    "danger-solid": "bg-apricot text-coal hover:bg-apricot/90 disabled:bg-apricot/50",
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
