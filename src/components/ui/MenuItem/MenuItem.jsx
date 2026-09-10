import { MENU_ITEM_SIZES } from "../controlStyles";

/**
 * One row in a popover menu.
 *
 * ⚠️ FIVE TREATMENTS FOR ONE ROW. The upload-sources popover ran `px-3 py-2
 * text-xs`, the products Add menu the same but with its own icon colour, the
 * assets category filter `px-3 py-1.5 text-xs`, the card's category menu `px-2
 * py-1 text-[10px]`, and each marked the selected row differently — `bg-coal/5`
 * in one, `bg-slate/20` in another. Menus that open a few hundred pixels apart
 * looked like they came from different products.
 *
 * ⚠️ SELECTED IS NOT HOVER. A row that is currently chosen keeps its tint when
 * the pointer is elsewhere, so `selected` sets the background rather than
 * relying on the hover state the way two of these used to.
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
        // eslint-disable-next-line @next/next/no-img-element
        <img src={iconSrc} alt={iconAlt} className={`shrink-0 opacity-70 ${scale.icon}`} />
      )}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </button>
  );
}
