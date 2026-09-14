import { BUTTON_SIZES, BUTTON_VARIANTS } from "../controlStyles";

/**
 * The one button in the product. Sizes are pitched at panel chrome, so there
 * is no reason to hand-roll a button rather than reach for this component.
 *
 * ⚠️ Heights are shared with the fields and filters they sit beside, see
 * controlStyles. A button next to a filter next to a search box only reads as
 * one row of chrome if all three are the same height.
 *
 * `icon` renders a leading icon at the size the button's scale calls for, so
 * callers stop picking `w-3.5` vs `w-4` vs `w-5` by hand.
 */
export default function Button({
  children,
  variant = "primary",
  size = "sm",
  icon: Icon = null,
  disabled = false,
  loading = false,
  fullWidth = false,
  className = "",
  type = "button",
  onClick,
  ...props
}) {
  const scale = BUTTON_SIZES[size] || BUTTON_SIZES.sm;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      className={`inline-flex items-center justify-center whitespace-nowrap font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 disabled:cursor-not-allowed ${
        BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary
      } ${scale.box} ${fullWidth ? "w-full" : ""} ${className}`}
      {...props}
    >
      {loading ? (
        <span
          className={`rounded-full border-2 border-current border-t-transparent animate-spin ${scale.icon}`}
        />
      ) : (
        Icon && <Icon className={`shrink-0 ${scale.icon}`} />
      )}
      {children}
    </button>
  );
}
