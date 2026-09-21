import { ICON_BUTTON_SIZES, BUTTON_VARIANTS } from "../controlStyles";

/**
 * A button whose whole label is its icon. Sizes are fixed squares off the
 * shared scale, and the icon is sized by the button rather than by the caller,
 * so icon buttons in the same row line up.
 *
 * ⚠️ `label` is required and becomes `aria-label`. An icon-only button has no
 * accessible name otherwise, and it also gets the tooltip, so the same string
 * says the same thing to a screen reader and to a pointer.
 *
 * `variant="surface"` is the one that sits ON an image (a delete on a creative
 * tile, a save on an ad thumbnail). It carries its own floating background
 * because it cannot rely on what is behind it.
 */
export default function IconButton({
  icon: Icon,
  label,
  // Defaults to `label`, so the pointer and the screen reader get the same
  // string. Pass `title={null}` when a <Tooltip> already wraps this — otherwise
  // the browser's own tooltip fires underneath the styled one.
  title = undefined,
  variant = "subtle",
  size = "sm",
  round = false,
  disabled = false,
  loading = false,
  className = "",
  type = "button",
  onClick,
  ...props
}) {
  const scale = ICON_BUTTON_SIZES[size] || ICON_BUTTON_SIZES.sm;

  return (
    <button
      type={type}
      title={title === undefined ? label : title || undefined}
      aria-label={label}
      disabled={disabled || loading}
      // ⚠️ Announced, not just drawn. A spinner replacing an icon tells a sighted
      // person the button is working and a screen reader nothing at all.
      aria-busy={loading || undefined}
      onClick={onClick}
      className={`inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 disabled:cursor-not-allowed ${
        round ? "rounded-full" : "rounded-md"
      } ${BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.subtle} ${scale.box} ${className}`}
      {...props}
    >
      {loading ? (
        // Same spinner as Button's loading state — one idea, drawn one way.
        <span className={`rounded-full border-2 border-current border-t-transparent animate-spin ${scale.icon}`} />
      ) : (
        <Icon className={scale.icon} />
      )}
    </button>
  );
}
