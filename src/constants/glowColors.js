/**
 * Shared glow effect colors used across chat and animation components
 * Used in: ChatInput, ChatAnimation, HomeChatLibrary, BlogSubscribeForm
 */
export const GLOW_COLORS = ["#795da5", "#bba8cF", "#F4A798", "#795da5"];

/**
 * Light-mode variant. The default pastels (lavender #bba8cf, apricot #F4A798)
 * wash out against the cream background, so the rotating border barely reads.
 * These are the same brand hues with the saturation turned up so the rainbow
 * ring stays clearly visible on a light surface. Pick via `useTheme().isDark`.
 */
export const GLOW_COLORS_LIGHT = ["#6a4d96", "#9b7fd4", "#ef7e69", "#6a4d96"];
