import { ICON_BUTTON_SIZES, BUTTON_VARIANTS } from "../controlStyles";

/**
 * A button whose whole label is its icon.
 *
 * ⚠️ THIS EXISTS BECAUSE THE SQUARE ONES DRIFTED FURTHEST. Panels had a close
 * button at `p-1 rounded-md`, a delete at `p-1.5 rounded`, a refresh at
 * `w-9 h-9 rounded-lg`, an expand at `w-7 h-9` (not square at all), and a chip
 * clear at `rounded-full p-0.5` — nine treatments for one kind of control, half
 * of them sized by padding so no two lined up in the same row. Sizes here are
 * fixed squares off the shared scale, and the icon is sized by the button
 * rather than by the caller.
 *
 * ⚠️ `label` IS REQUIRED AND BECOMES `aria-label`. An icon-only button has no
 * accessible name otherwise, and it also gets the tooltip — the same string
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
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 disabled:cursor-not-allowed ${
        round ? "rounded-full" : "rounded-md"
      } ${BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.subtle} ${scale.box} ${className}`}
      {...props}
    >
      <Icon className={scale.icon} />
    </button>
  );
}
