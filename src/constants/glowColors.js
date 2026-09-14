/**
 * The rotating glow ring on the chat composer, as CSS custom properties.
 *
 * ⚠️ These must stay var() references, never hex or a theme-branched array.
 * ThemeProvider starts dark and only reads localStorage in an effect, so any
 * value chosen at render time by `useTheme().isDark` (even guarded on
 * `mounted`) can differ between server and client and produce an unpatchable
 * hydration mismatch. Since the rendered string never depends on the theme,
 * the browser substitutes the colours from :root / :root.dark in globals.css,
 * and the ring also follows the theme toggle instantly with no re-render.
 *
 * ⚠️ Adding a colour means adding a token in both blocks of globals.css. A
 * var() with no definition resolves to nothing and the gradient stop vanishes.
 */
export const GLOW_COLORS = [
  "var(--glow-1)",
  "var(--glow-2)",
  "var(--glow-3)",
  "var(--glow-4)",
];

