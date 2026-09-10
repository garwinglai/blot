import { BUTTON_SIZES, BUTTON_VARIANTS } from "../controlStyles";

/**
 * The one button in the product.
 *
 * ⚠️ PANELS USED TO HAND-ROLL EVERY BUTTON, and the reason was this file. The
 * size scale was written for marketing pages (`md` was `text-base` on a 40px
 * box), so a panel toolbar could not use it without looking like a landing
 * page dropped into a sidebar. Sixty-odd buttons got written by hand instead,
 * and they drifted into three different "primary" colours (plum, coal, ink),
 * four border treatments, and seven text sizes. The sizes below are pitched at
 * panel chrome, so there is no longer a reason to reach past this component.
 *
 * ⚠️ HEIGHTS ARE SHARED WITH THE FIELDS AND FILTERS THEY SIT BESIDE — see
 * CONTROL_HEIGHTS in controlStyles. A button next to a filter next to a search
 * box is one row of chrome, and it only reads as one row if all three are the
 * same height.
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
