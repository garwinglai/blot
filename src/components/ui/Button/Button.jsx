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
    primary: "bg-plum text-paper hover:bg-plum/90 disabled:bg-plum/50",
    secondary: "bg-ink text-paper hover:bg-ink/80 disabled:bg-ink/50",
    muted: "bg-grape text-paper hover:bg-grape/90 disabled:bg-grape/30 disabled:text-paper/50",
    outline:
      "border-2 border-ink text-ink hover:bg-ink hover:text-paper disabled:border-ink/50 disabled:text-ink/50",
    ghost: "text-ink hover:bg-ink/10 disabled:text-ink/50",
    danger: "border-2 border-apricot text-apricot hover:bg-apricot hover:text-paper disabled:bg-apricot/50",
    "danger-solid": "bg-apricot text-paper hover:bg-apricot/90 disabled:bg-apricot/50",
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
      {loading ? "Loading..." : children}
    </button>
  );
}
