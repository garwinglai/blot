/**
 * The one visual definition of a control — buttons, filters, and the fields
 * they share a row with.
 *
 * ⚠️ THESE SIT WITHIN A FEW PIXELS OF EACH OTHER ON ONE SCREEN. The campaign
 * page shows the date range in its tabs row, the linked product directly above
 * it, and the trend chart's granularity + metric dropdowns just below — four
 * controls doing the same job. They had three different treatments between them
 * (silver-filled and bordered, slate-tinted and borderless, a rounded-full chip)
 * and three different chevrons, which read as three unrelated kinds of thing.
 * One definition, imported by all of them, so a change to how a filter looks is
 * one change rather than four.
 *
 * ⚠️ ONE HEIGHT SCALE, NOT FOUR. Buttons ran 32/40, filters ran 30/38, the
 * search box ran 36/40, and the text field ran 36 — so a toolbar with a field,
 * a filter and a button in it was three heights on one line and read as three
 * rows of chrome. Everything is pitched at CONTROL_HEIGHTS now. `md` is 36
 * because that is where Input and SearchInput already were, and they are the
 * controls a row is usually built around.
 *
 * Written as whole literal class strings on purpose: Tailwind scans source text,
 * so a class assembled from fragments generates no CSS at all.
 */

/**
 *   xs  28  a second action inside a dense row — a card footer, a list item
 *   sm  32  the panel default: toolbars, inline actions, modal footers
 *   md  36  a control on a form row, beside an Input or a SearchInput
 *   lg  44  the one call to action on a marketing page or a full-width modal
 */
export const CONTROL_HEIGHTS = { xs: "h-7", sm: "h-8", md: "h-9", lg: "h-11" };

export const BUTTON_SIZES = {
  xs: { box: "h-7 px-2.5 gap-1 text-[12px]", icon: "w-3.5 h-3.5" },
  sm: { box: "h-8 px-3 gap-1.5 text-[13px]", icon: "w-4 h-4" },
  md: { box: "h-9 px-4 gap-2 text-sm", icon: "w-4 h-4" },
  lg: { box: "h-11 px-6 gap-2 text-base", icon: "w-5 h-5" },
};

/** Square, icon-only. Same heights, so an icon button lines up in any row. */
export const ICON_BUTTON_SIZES = {
  xs: { box: "w-7 h-7", icon: "w-3.5 h-3.5" },
  sm: { box: "w-8 h-8", icon: "w-4 h-4" },
  md: { box: "w-9 h-9", icon: "w-5 h-5" },
  lg: { box: "w-11 h-11", icon: "w-5 h-5" },
};

/**
 * ⚠️ EVERY PAIRING IS CONTRAST-CHECKED IN BOTH THEMES. Three rules survived:
 *   1. a solid `bg-plum` always takes `text-on-plum`, never a literal cream —
 *      plum brightens in dark and cream stops being legible on it (3.1:1).
 *   2. `apricot` and `grape` are LIGHT fills in BOTH themes, so their label is
 *      `coal`, not cream. Cream on them measured 1.8:1 and 2.1:1.
 *   3. `coal` is a fixed anchor, so a coal button on the dark page is a button
 *      on a background 4 shades from it. It swaps to `raised` in dark.
 *
 * ⚠️ NEVER `text-white` OR `bg-white` HERE OR AT A CALL SITE. They do not flip,
 * so they are a light-mode button that survived into dark mode. Panels had four
 * of these. Use `cream`/`coal` for a fill that must not flip, and the theme
 * tokens for everything else.
 */
export const BUTTON_VARIANTS = {
  // The one main action in a view. Plum is the brand, and it is the only accent
  // that carries its own label colour across themes.
  primary: "bg-plum text-on-plum hover:bg-plum/90 disabled:bg-plum/50",

  // A solid neutral. Light: a near-black button. Dark: the floating surface
  // tone, because a coal button on a coal page is not a button.
  secondary:
    "bg-coal text-cream hover:bg-coal/80 disabled:bg-coal/50 dark:bg-raised dark:text-ink dark:hover:bg-raised/80 dark:disabled:bg-raised/50",

  // The panel workhorse: a bordered neutral that does not compete with primary.
  outline:
    "border border-silver text-ink hover:bg-ink/5 hover:border-slate disabled:opacity-40 disabled:hover:bg-transparent",

  // Quieter still — a labelled action that reads as chrome, not as a button,
  // until you point at it. This is what most hand-rolled panel buttons were.
  subtle:
    "text-slate hover:text-ink hover:bg-slate/10 disabled:opacity-40 disabled:hover:bg-transparent",

  // Same weight as `subtle` but starts at full contrast.
  ghost: "text-ink hover:bg-ink/10 disabled:opacity-40 disabled:hover:bg-transparent",

  // Brand-tinted, for an action that belongs to Blot rather than to the user.
  "plum-soft":
    "bg-plum/10 border border-plum/30 text-plum hover:bg-plum/20 disabled:opacity-50 disabled:hover:bg-plum/10",
  "outline-plum":
    "border border-plum/40 text-plum hover:bg-plum/10 disabled:opacity-50 disabled:hover:bg-transparent",

  muted: "bg-grape text-coal hover:bg-grape/90 disabled:bg-grape/30 disabled:text-coal/50",

  // Floats ON an image — a save on an ad thumbnail, a delete on a creative tile.
  // It carries its own background because it cannot rely on what is behind it,
  // and `raised` is the token that is a floating surface in either theme.
  surface:
    "bg-raised/90 text-ink shadow-sm backdrop-blur-sm hover:bg-raised disabled:opacity-40 disabled:hover:bg-raised/90",

  // apricot = destructive. `-deep` is the token pitched to clear 4.5:1 as TEXT
  // in whichever theme is on; flat `apricot` is the fill, and takes coal.
  danger:
    "border border-apricot/50 text-apricot-deep hover:bg-apricot hover:text-coal hover:border-apricot disabled:opacity-40 disabled:hover:bg-transparent",
  "danger-solid": "bg-apricot text-coal hover:bg-apricot/90 disabled:bg-apricot/50",
  "danger-subtle":
    "text-slate hover:text-apricot-deep hover:bg-apricot/10 disabled:opacity-40 disabled:hover:bg-transparent",
};

/** Rows in a popover menu. `sm` is for a menu hanging off a thumbnail. */
export const MENU_ITEM_SIZES = {
  sm: { box: "gap-2 px-2 py-1.5 text-[11px]", icon: "w-3.5 h-3.5" },
  md: { box: "gap-2.5 px-3 py-2 text-xs", icon: "w-4 h-4" },
};

/** A filter is a control, so it wears the same border, radius and heights. */
export const FILTER_TRIGGER =
  "appearance-none bg-paper border border-silver rounded-md text-ink outline-none hover:border-slate transition-colors focus-visible:border-plum";

// Padding leaves room on the right for the absolutely positioned chevron below.
export const FILTER_SIZES = {
  sm: "h-8 pl-2.5 pr-7 text-[13px]",
  md: "h-9 pl-3 pr-8 text-sm",
};

export const FILTER_ICON = {
  sm: "w-4 h-4 right-1.5",
  md: "w-4 h-4 right-2",
};
