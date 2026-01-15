/**
 * Font Pairings
 *
 * Validated font combinations for different brand energies.
 * Each pairing includes a primary (headline) and secondary (support) font.
 */

/**
 * Pre-validated font pairings by brand energy
 */
export const FONT_PAIRINGS = {
  // Premium/Luxury
  premium: [
    {
      primary: "Playfair Display",
      secondary: "Raleway",
      description: "Classic luxury, high-end fashion",
      primaryWeight: 700,
      secondaryWeight: 300,
    },
    {
      primary: "Cormorant",
      secondary: "Montserrat",
      description: "Refined elegance, beauty brands",
      primaryWeight: 600,
      secondaryWeight: 400,
    },
    {
      primary: "Bodoni Moda",
      secondary: "DM Sans",
      description: "Fashion magazine, editorial",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "DM Serif Display",
      secondary: "Inter",
      description: "Modern premium, tech luxury",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
  ],

  // Bold/Energetic
  bold: [
    {
      primary: "Bebas Neue",
      secondary: "Open Sans",
      description: "Impactful headlines, universal",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
    {
      primary: "Anton",
      secondary: "Roboto",
      description: "Ultra bold, fitness/sports",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
    {
      primary: "League Spartan",
      secondary: "Lora",
      description: "Bold modern, versatile",
      primaryWeight: 800,
      secondaryWeight: 400,
    },
    {
      primary: "Oswald",
      secondary: "Lato",
      description: "Condensed impact, space-efficient",
      primaryWeight: 600,
      secondaryWeight: 400,
    },
    {
      primary: "Alfa Slab One",
      secondary: "Open Sans",
      description: "Ultra slab, sports/beer brands",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
  ],

  // Modern/Clean
  modern: [
    {
      primary: "Montserrat",
      secondary: "Lora",
      description: "Geometric modern, lifestyle",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "Inter",
      secondary: "Playfair Display",
      description: "Tech modern with serif accent",
      primaryWeight: 700,
      secondaryWeight: 600,
    },
    {
      primary: "Plus Jakarta Sans",
      secondary: "DM Serif Display",
      description: "Clean geometric, SaaS/tech",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "Space Grotesk",
      secondary: "Inter",
      description: "Futuristic tech, startups",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "Outfit",
      secondary: "Libre Baskerville",
      description: "Minimal geometric, editorial",
      primaryWeight: 600,
      secondaryWeight: 400,
    },
  ],

  // Playful/Friendly
  playful: [
    {
      primary: "Poppins",
      secondary: "Lora",
      description: "Friendly modern, approachable",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "Nunito",
      secondary: "Libre Baskerville",
      description: "Rounded friendly, warm brands",
      primaryWeight: 800,
      secondaryWeight: 400,
    },
    {
      primary: "Quicksand",
      secondary: "Lora",
      description: "Soft playful, children/pets",
      primaryWeight: 600,
      secondaryWeight: 400,
    },
    {
      primary: "Rubik",
      secondary: "Playfair Display",
      description: "Modern friendly, balanced",
      primaryWeight: 700,
      secondaryWeight: 600,
    },
    {
      primary: "Righteous",
      secondary: "Open Sans",
      description: "Retro fun, entertainment",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
    {
      primary: "Bungee",
      secondary: "Poppins",
      description: "Urban playful, streetwear",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
  ],

  // Elegant/Sophisticated
  elegant: [
    {
      primary: "Libre Baskerville",
      secondary: "Source Sans Pro",
      description: "Classic editorial, traditional",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "Lora",
      secondary: "Raleway",
      description: "Warm elegance, artisan brands",
      primaryWeight: 600,
      secondaryWeight: 400,
    },
    {
      primary: "Cormorant",
      secondary: "Work Sans",
      description: "Delicate elegance, beauty",
      primaryWeight: 500,
      secondaryWeight: 400,
    },
  ],

  // Casual/Authentic
  casual: [
    {
      primary: "Caveat",
      secondary: "Open Sans",
      description: "Handwritten casual, personal",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
    {
      primary: "Pacifico",
      secondary: "Lato",
      description: "Script casual, beach/surf",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
    {
      primary: "Permanent Marker",
      secondary: "Open Sans",
      description: "Hand-drawn authentic",
      primaryWeight: 400,
      secondaryWeight: 400,
    },
    {
      primary: "Kalam",
      secondary: "Lato",
      description: "Casual notes, friendly",
      primaryWeight: 700,
      secondaryWeight: 400,
    },
  ],
};

/**
 * Get pairings for a specific energy
 */
export function getPairingsForEnergy(energy) {
  return FONT_PAIRINGS[energy] || FONT_PAIRINGS.modern;
}

/**
 * Get best pairing for brand characteristics
 */
export function selectPairing(brandEnergy, preferences = {}) {
  const energyMap = {
    calm: "elegant",
    moderate: "modern",
    energetic: "bold",
    playful: "playful",
    premium: "premium",
    casual: "casual",
  };

  const mappedEnergy = energyMap[brandEnergy] || "modern";
  const pairings = FONT_PAIRINGS[mappedEnergy];

  if (!pairings || pairings.length === 0) {
    return FONT_PAIRINGS.modern[0];
  }

  // If no preferences, return first (default best)
  if (!preferences.industry) {
    return pairings[0];
  }

  // Industry-specific adjustments
  const industryPairings = {
    fashion: ["premium", "elegant"],
    tech: ["modern"],
    food: ["playful", "casual"],
    fitness: ["bold"],
    beauty: ["premium", "elegant"],
    finance: ["modern", "elegant"],
  };

  const preferredEnergies = industryPairings[preferences.industry] || [mappedEnergy];

  // Find best match across preferred energies
  for (const prefEnergy of preferredEnergies) {
    const options = FONT_PAIRINGS[prefEnergy];
    if (options && options.length > 0) {
      return options[0];
    }
  }

  return pairings[0];
}

/**
 * Get mixed font pairing for multi-font headlines
 */
export function getMixedFontSuggestion(primaryFont, accentType = "script") {
  const accentFonts = {
    script: ["Pacifico", "Caveat", "Dancing Script", "Satisfy"],
    condensed: ["Oswald", "Barlow Condensed", "Roboto Condensed"],
    display: ["Righteous", "Bungee", "Monoton"],
    serif: ["Playfair Display", "Cormorant", "Bodoni Moda"],
    sans: ["Inter", "Montserrat", "Poppins"],
  };

  const options = accentFonts[accentType] || accentFonts.script;

  // Return a font that's different from primary
  return options.find((f) => f !== primaryFont) || options[0];
}
