// Curated Google Fonts organized by category
export const GOOGLE_FONTS = [
  // Serif
  { name: "Playfair Display", category: "serif" },
  { name: "Merriweather", category: "serif" },
  { name: "Lora", category: "serif" },
  { name: "Crimson Text", category: "serif" },
  { name: "EB Garamond", category: "serif" },
  { name: "Libre Baskerville", category: "serif" },
  { name: "Source Serif Pro", category: "serif" },
  { name: "Cormorant Garamond", category: "serif" },
  { name: "Spectral", category: "serif" },
  { name: "Bitter", category: "serif" },
  { name: "Noto Serif", category: "serif" },
  { name: "PT Serif", category: "serif" },
  // Sans-Serif
  { name: "Inter", category: "sans" },
  { name: "Roboto", category: "sans" },
  { name: "Open Sans", category: "sans" },
  { name: "Poppins", category: "sans" },
  { name: "Montserrat", category: "sans" },
  { name: "Lato", category: "sans" },
  { name: "Nunito", category: "sans" },
  { name: "Work Sans", category: "sans" },
  { name: "Raleway", category: "sans" },
  { name: "DM Sans", category: "sans" },
  { name: "Source Sans Pro", category: "sans" },
  { name: "Outfit", category: "sans" },
  { name: "Plus Jakarta Sans", category: "sans" },
  { name: "Manrope", category: "sans" },
  { name: "Figtree", category: "sans" },
  // Display
  { name: "Bebas Neue", category: "display" },
  { name: "Oswald", category: "display" },
  { name: "Abril Fatface", category: "display" },
  { name: "Righteous", category: "display" },
  { name: "Archivo Black", category: "display" },
  { name: "Anton", category: "display" },
  { name: "Alfa Slab One", category: "display" },
  { name: "Bowlby One SC", category: "display" },
  { name: "Rubik Mono One", category: "display" },
  { name: "Black Ops One", category: "display" },
  // Handwriting/Script
  { name: "Caveat", category: "script" },
  { name: "Dancing Script", category: "script" },
  { name: "Pacifico", category: "script" },
  { name: "Satisfy", category: "script" },
  { name: "Great Vibes", category: "script" },
  { name: "Sacramento", category: "script" },
  { name: "Kalam", category: "script" },
  { name: "Indie Flower", category: "script" },
  { name: "Patrick Hand", category: "script" },
  { name: "Shadows Into Light", category: "script" },
  // Monospace
  { name: "JetBrains Mono", category: "mono" },
  { name: "Fira Code", category: "mono" },
  { name: "Source Code Pro", category: "mono" },
  { name: "IBM Plex Mono", category: "mono" },
  { name: "Roboto Mono", category: "mono" },
  { name: "Space Mono", category: "mono" },
  { name: "Ubuntu Mono", category: "mono" },
  { name: "Inconsolata", category: "mono" },
];

export const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "serif", label: "Serif" },
  { id: "sans", label: "Sans" },
  { id: "display", label: "Display" },
  { id: "script", label: "Script" },
  { id: "mono", label: "Mono" },
];

// Track which fonts have been loaded
const loadedFonts = new Set();

export function loadFont(fontName) {
  if (loadedFonts.has(fontName)) return;
  loadedFonts.add(fontName);

  const link = document.createElement("link");
  link.href = `https://fonts.googleapis.com/css2?family=${fontName.replace(/ /g, "+")}&display=swap`;
  link.rel = "stylesheet";
  document.head.appendChild(link);
}
