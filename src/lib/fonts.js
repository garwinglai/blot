/**
 * Google Fonts Configuration
 * Fonts available for ad text layers
 */

import {
  Inter,
  Outfit,
  Playfair_Display,
  DM_Sans,
  Poppins,
  Montserrat,
  // Fun/funky fonts for variety
  Fredoka,
  Righteous,
  Caveat,
  Indie_Flower,
  Pacifico,
  Bangers,
} from "next/font/google";

// Initialize fonts with Next.js font optimization
export const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-outfit",
});

export const playfair = Playfair_Display({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-playfair",
});

export const dmSans = DM_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-dm-sans",
});

export const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-poppins",
});

export const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

// Fun/funky fonts
export const fredoka = Fredoka({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-fredoka",
});

export const righteous = Righteous({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-righteous",
});

export const caveat = Caveat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-caveat",
});

export const indieFlower = Indie_Flower({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-indie-flower",
});

export const pacifico = Pacifico({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-pacifico",
});

export const bangers = Bangers({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-bangers",
});

// Font options for UI selection
export const FONT_OPTIONS = [
  { label: "Inter", value: "Inter", className: inter.className },
  { label: "Outfit", value: "Outfit", className: outfit.className },
  { label: "Playfair Display", value: "Playfair Display", className: playfair.className },
  { label: "DM Sans", value: "DM Sans", className: dmSans.className },
  { label: "Poppins", value: "Poppins", className: poppins.className },
  { label: "Montserrat", value: "Montserrat", className: montserrat.className },
  { label: "Fredoka", value: "Fredoka", className: fredoka.className },
  { label: "Righteous", value: "Righteous", className: righteous.className },
  { label: "Caveat", value: "Caveat", className: caveat.className },
  { label: "Indie Flower", value: "Indie Flower", className: indieFlower.className },
  { label: "Pacifico", value: "Pacifico", className: pacifico.className },
  { label: "Bangers", value: "Bangers", className: bangers.className },
];

// Get font family string for canvas rendering
export function getFontFamily(fontName) {
  const fontMap = {
    Inter: "Inter, sans-serif",
    Outfit: "Outfit, sans-serif",
    "Playfair Display": "'Playfair Display', serif",
    "DM Sans": "'DM Sans', sans-serif",
    Poppins: "Poppins, sans-serif",
    Montserrat: "Montserrat, sans-serif",
    Fredoka: "Fredoka, sans-serif",
    Righteous: "Righteous, sans-serif",
    Caveat: "Caveat, cursive",
    "Indie Flower": "'Indie Flower', cursive",
    Pacifico: "Pacifico, cursive",
    Bangers: "Bangers, cursive",
  };

  return fontMap[fontName] || "Inter, sans-serif";
}

// CSS variables string for including all fonts
export const fontVariables = [
  inter.variable,
  outfit.variable,
  playfair.variable,
  dmSans.variable,
  poppins.variable,
  montserrat.variable,
  fredoka.variable,
  righteous.variable,
  caveat.variable,
  indieFlower.variable,
  pacifico.variable,
  bangers.variable,
].join(" ");

/**
 * Font personality mapping
 * Maps brand personality keywords to appropriate font pairings
 */
export const FONT_PERSONALITIES = {
  "modern-clean": { heading: "Inter", body: "Inter" },
  "bold-display": { heading: "Outfit", body: "Poppins" },
  "elegant-serif": { heading: "Playfair Display", body: "DM Sans" },
  "friendly-rounded": { heading: "Fredoka", body: "DM Sans" },
  "retro-funky": { heading: "Righteous", body: "Fredoka" },
  "hand-drawn": { heading: "Caveat", body: "Indie Flower" },
  "playful-bouncy": { heading: "Bangers", body: "Fredoka" },
  "script-casual": { heading: "Pacifico", body: "DM Sans" },
};

/**
 * Get font family pair for a personality type
 * @param {string} personality - Personality key like "retro-funky"
 * @returns {{ heading: string, body: string }} Font family names
 */
export function getFontsForPersonality(personality) {
  return FONT_PERSONALITIES[personality] || FONT_PERSONALITIES["modern-clean"];
}
