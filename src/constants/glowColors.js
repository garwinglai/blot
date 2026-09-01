/**
 * The rotating glow ring on the chat composer, as CSS custom properties.
 *
 * ⚠️ THESE ARE var() REFERENCES, NOT HEX, AND THAT IS THE WHOLE POINT. There
 * used to be two arrays here — GLOW_COLORS and GLOW_COLORS_LIGHT — chosen at
 * render time with `useTheme().isDark`. That is a hydration bug by construction:
 * ThemeProvider starts dark and only reads localStorage in an effect, so the
 * server always emitted the dark ring, and a light-mode client hydrated a
 * different conic-gradient. React reported an unpatchable mismatch on /home.
 *
 * Guarding the branch on `mounted` was tried and was NOT enough — the provider's
 * effect can run before this subtree hydrates, flipping the value mid-hydration.
 * The only version that cannot break is one where the rendered string does not
 * depend on the theme at all. The browser substitutes the colours from :root /
 * :root.dark in globals.css.
 *
 * Bonus: the ring now follows the theme toggle instantly, with no re-render.
 *
 * ⚠️ ADDING A COLOUR MEANS ADDING A TOKEN IN BOTH BLOCKS of globals.css. A
 * var() with no definition resolves to nothing and the gradient stop vanishes.
 */
export const GLOW_COLORS = [
  "var(--glow-1)",
  "var(--glow-2)",
  "var(--glow-3)",
  "var(--glow-4)",
];

/**
 * @deprecated Kept as an alias so nothing breaks mid-refactor. Both names now
 * resolve to the same theme-aware tokens; there is no second palette to pick.
 */
export const GLOW_COLORS_LIGHT = GLOW_COLORS;
