import { MENU_ITEM_SIZES } from "../controlStyles";

/**
 * One row in a popover menu, shared so every menu in the product looks the same
 * regardless of where it opens.
 *
 * `selected` is not hover: a row that is currently chosen keeps its tint when
 * the pointer is elsewhere, so it sets the background directly rather than
 * relying on the hover state.
 */
export default function MenuItem({
  children,
  icon: Icon = null,
  iconSrc = null,
  iconAlt = "",
  // Sits hard right, after the label truncates — a "Connect" nudge, a count,
  // a checkmark. Kept out of `children` so the label can truncate without it.
  trailing = null,
  selected = false,
  size = "md",
  disabled = false,
  className = "",
  type = "button",
  onClick,
  ...props
}) {
  const scale = MENU_ITEM_SIZES[size] || MENU_ITEM_SIZES.md;

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      aria-current={selected || undefined}
      className={`flex w-full items-center text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        scale.box
      } ${
        selected ? "bg-plum/10 font-medium text-ink" : "text-ink hover:bg-slate/10"
      } ${className}`}
      {...props}
    >
      {Icon && <Icon className={`shrink-0 text-slate ${scale.icon}`} />}
      {iconSrc && (
        <img src={iconSrc} alt={iconAlt} className={`shrink-0 opacity-70 ${scale.icon}`} />
      )}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </button>
  );
}
