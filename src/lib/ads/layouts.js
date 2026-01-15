/**
 * Layout System for Ad Generation V3
 * Defines product positioning, text zones, and spacing rules
 */

// =============================================================================
// AD FORMAT DIMENSIONS
// =============================================================================

export const AD_FORMATS = {
  square: {
    key: "square",
    width: 1024,
    height: 1024,
    label: "Square (1:1)",
    platforms: ["Instagram", "Facebook"],
  },
  portrait: {
    key: "portrait",
    width: 1024,
    height: 1280,
    label: "Portrait (4:5)",
    platforms: ["Instagram Feed", "Pinterest"],
  },
  wide: {
    key: "wide",
    width: 1820,
    height: 1024,
    label: "Wide (16:9)",
    platforms: ["YouTube", "LinkedIn", "Twitter"],
  },
  story: {
    key: "story",
    width: 1080,
    height: 1920,
    label: "Story (9:16)",
    platforms: ["Instagram Story", "TikTok"],
  },
};

// =============================================================================
// SPACING RULES (as percentage of canvas)
// =============================================================================

export const SPACING = {
  // Safe zones - never put content here
  margin_from_edge: 6, // %

  // Between elements
  headline_to_subhead: 3, // %
  subhead_to_cta: 4, // %
  text_block_to_product: 8, // %
  cta_to_logo: 5, // %

  // Logo sizing
  logo_size: 8, // % of canvas width
  logo_margin: 5, // % from edge
};

// =============================================================================
// LAYOUT TEMPLATES
// =============================================================================

export const LAYOUT_TEMPLATES = {
  "product-center": {
    key: "product-center",
    name: "Product Center",
    description: "Product as hero in center, text above or below",
    best_for: ["hero product shot", "symmetrical products", "main product feature"],

    // Product positioning - increased for hero impact
    product: {
      position: "center",
      anchor: { x: 0.5, y: 0.55 }, // Slightly lower to give headline room
      sizePercent: 55, // Increased from 50%
      maxWidthPercent: 75, // Increased from 70%
    },

    // Text positioning - adjusted for collision prevention
    // Headline at top, subhead pushed lower, CTA at bottom
    text: {
      position: "top",
      headline: { x: 50, y: 8, align: "center" },  // Higher (was 15)
      subhead: { x: 50, y: 20, align: "center" },  // Closer to headline (was 25)
      cta: { x: 50, y: 90, align: "center" },       // Bottom (was 88)
    },

    // Logo
    logo: {
      position: "bottom-right",
      x: 92, y: 92,
    },

    // Gradient recommendation
    gradient: "radial-vignette",
  },

  "product-left-text-right": {
    key: "product-left-text-right",
    name: "Product Left, Text Right",
    description: "Product on left third, text on right side",
    best_for: ["tall products", "showing product detail", "vertical products"],

    product: {
      position: "left",
      anchor: { x: 0.25, y: 0.5 },
      sizePercent: 65,
      maxWidthPercent: 45,
    },

    text: {
      position: "right",
      headline: { x: 70, y: 35, align: "left" },
      subhead: { x: 70, y: 50, align: "left" },
      cta: { x: 70, y: 70, align: "left" },
    },

    logo: {
      position: "bottom-right",
      x: 92, y: 92,
    },

    gradient: "linear-horizontal",
  },

  "product-right-text-left": {
    key: "product-right-text-left",
    name: "Product Right, Text Left",
    description: "Text on left side, product on right",
    best_for: ["reading flow emphasis", "product showcase"],

    product: {
      position: "right",
      anchor: { x: 0.75, y: 0.5 },
      sizePercent: 65,
      maxWidthPercent: 45,
    },

    text: {
      position: "left",
      headline: { x: 8, y: 35, align: "left" },
      subhead: { x: 8, y: 50, align: "left" },
      cta: { x: 8, y: 70, align: "left" },
    },

    logo: {
      position: "bottom-left",
      x: 8, y: 92,
    },

    gradient: "linear-horizontal",
  },

  "product-top-text-bottom": {
    key: "product-top-text-bottom",
    name: "Product Top, Text Bottom",
    description: "Product in upper area, text at bottom",
    best_for: ["wide products", "product with context", "packaged goods"],

    product: {
      position: "top",
      anchor: { x: 0.5, y: 0.35 },
      sizePercent: 45,
      maxWidthPercent: 80,
    },

    text: {
      position: "bottom",
      headline: { x: 50, y: 68, align: "center" },
      subhead: { x: 50, y: 78, align: "center" },
      cta: { x: 50, y: 90, align: "center" },
    },

    logo: {
      position: "top-right",
      x: 92, y: 8,
    },

    gradient: "linear-top-down",
  },

  "product-bottom-text-top": {
    key: "product-bottom-text-top",
    name: "Product Bottom, Text Top",
    description: "Text at top, product grounded at bottom",
    best_for: ["grounded products", "shoes", "items that sit", "furniture"],

    product: {
      position: "bottom",
      anchor: { x: 0.5, y: 0.7 },
      sizePercent: 50,
      maxWidthPercent: 70,
    },

    text: {
      position: "top",
      headline: { x: 50, y: 12, align: "center" },
      subhead: { x: 50, y: 22, align: "center" },
      cta: { x: 50, y: 32, align: "center" },
    },

    logo: {
      position: "top-right",
      x: 92, y: 8,
    },

    gradient: "linear-bottom-up",
  },

  "typography-only": {
    key: "typography-only",
    name: "Typography Only",
    description: "Text as the hero element, no product image",
    best_for: ["service businesses", "message-driven ads", "no product image", "brand campaigns"],

    product: null, // No product

    text: {
      position: "center",
      headline: { x: 50, y: 40, align: "center" },
      subhead: { x: 50, y: 55, align: "center" },
      cta: { x: 50, y: 75, align: "center" },
    },

    logo: {
      position: "bottom-center",
      x: 50, y: 90,
    },

    gradient: "subtle-solid",
  },

  "split-diagonal": {
    key: "split-diagonal",
    name: "Split Diagonal",
    description: "Dynamic diagonal split with product and text",
    best_for: ["dynamic feel", "sporty brands", "energetic", "action shots"],

    product: {
      position: "diagonal-right",
      anchor: { x: 0.65, y: 0.5 },
      sizePercent: 55,
      maxWidthPercent: 50,
    },

    text: {
      position: "diagonal-left",
      headline: { x: 8, y: 30, align: "left" },
      subhead: { x: 8, y: 45, align: "left" },
      cta: { x: 8, y: 65, align: "left" },
    },

    logo: {
      position: "bottom-left",
      x: 8, y: 92,
    },

    gradient: "linear-diagonal",
  },

  "minimal-product-focus": {
    key: "minimal-product-focus",
    name: "Minimal Product Focus",
    description: "Large product, minimal text - let the product speak",
    best_for: ["premium products", "visual products", "minimal branding"],

    product: {
      position: "center",
      anchor: { x: 0.5, y: 0.45 },
      sizePercent: 60,
      maxWidthPercent: 80,
    },

    text: {
      position: "bottom",
      headline: { x: 50, y: 82, align: "center" },
      subhead: null, // No subhead
      cta: { x: 50, y: 92, align: "center" },
    },

    logo: {
      position: "top-left",
      x: 8, y: 8,
    },

    gradient: "subtle-solid",
  },
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Get layout template by key
 * @param {string} key - Layout template key
 * @returns {Object} Layout template
 */
export function getLayout(key) {
  return LAYOUT_TEMPLATES[key] || LAYOUT_TEMPLATES["product-center"];
}

/**
 * Get format dimensions
 * @param {string} format - Format key
 * @returns {Object} Format with width/height
 */
export function getFormatDimensions(format) {
  return AD_FORMATS[format] || AD_FORMATS.square;
}

/**
 * Calculate pixel positions from percentage layout
 * @param {Object} layout - Layout template
 * @param {number} width - Canvas width
 * @param {number} height - Canvas height
 * @returns {Object} Positions in pixels
 */
export function calculatePositions(layout, width, height) {
  const positions = {
    text: {},
    product: null,
    logo: null,
  };

  // Text positions
  if (layout.text.headline) {
    positions.text.headline = {
      x: (layout.text.headline.x / 100) * width,
      y: (layout.text.headline.y / 100) * height,
      align: layout.text.headline.align,
    };
  }

  if (layout.text.subhead) {
    positions.text.subhead = {
      x: (layout.text.subhead.x / 100) * width,
      y: (layout.text.subhead.y / 100) * height,
      align: layout.text.subhead.align,
    };
  }

  if (layout.text.cta) {
    positions.text.cta = {
      x: (layout.text.cta.x / 100) * width,
      y: (layout.text.cta.y / 100) * height,
      align: layout.text.cta.align,
    };
  }

  // Product position
  if (layout.product) {
    const productHeight = (layout.product.sizePercent / 100) * height;
    const productMaxWidth = (layout.product.maxWidthPercent / 100) * width;

    positions.product = {
      anchorX: layout.product.anchor.x * width,
      anchorY: layout.product.anchor.y * height,
      maxHeight: productHeight,
      maxWidth: productMaxWidth,
    };
  }

  // Logo position
  if (layout.logo) {
    const logoSize = (SPACING.logo_size / 100) * width;
    positions.logo = {
      x: (layout.logo.x / 100) * width,
      y: (layout.logo.y / 100) * height,
      size: logoSize,
    };
  }

  return positions;
}

/**
 * Get best layout for a given context
 * @param {Object} options
 * @param {boolean} options.hasProductImage - Whether a product image is available
 * @param {string} options.productAspect - "tall", "wide", or "square"
 * @param {string[]} options.brandPersonality - Brand personality traits
 * @returns {string} Recommended layout key
 */
export function recommendLayout({ hasProductImage, productAspect, brandPersonality = [] }) {
  if (!hasProductImage) {
    return "typography-only";
  }

  // Check for sporty/dynamic personality
  const isDynamic = brandPersonality.some((p) =>
    ["sporty", "energetic", "dynamic", "bold"].includes(p.toLowerCase())
  );

  if (isDynamic) {
    return "split-diagonal";
  }

  // Check for minimal/luxury
  const isMinimal = brandPersonality.some((p) =>
    ["minimal", "luxury", "premium", "elegant"].includes(p.toLowerCase())
  );

  if (isMinimal) {
    return "minimal-product-focus";
  }

  // Based on product aspect ratio
  if (productAspect === "tall") {
    return "product-left-text-right";
  }

  if (productAspect === "wide") {
    return "product-top-text-bottom";
  }

  // Default: product center
  return "product-center";
}

/**
 * Calculate text width constraint based on layout and format
 * @param {Object} layout - Layout template
 * @param {number} canvasWidth - Canvas width in pixels
 * @returns {number} Maximum text width in pixels
 */
export function calculateTextWidth(layout, canvasWidth) {
  const textPosition = layout.text.position;

  // Side-positioned text gets narrower width
  if (textPosition === "left" || textPosition === "right" || textPosition === "diagonal-left") {
    return canvasWidth * 0.4; // 40% of canvas
  }

  // Centered text can be wider
  return canvasWidth * 0.85; // 85% of canvas
}

// Export layout keys for UI selection
export const LAYOUT_OPTIONS = Object.entries(LAYOUT_TEMPLATES).map(([key, layout]) => ({
  key,
  name: layout.name,
  description: layout.description,
  best_for: layout.best_for,
  hasProduct: layout.product !== null,
}));

// Export format options for UI selection
export const FORMAT_OPTIONS = Object.entries(AD_FORMATS).map(([key, format]) => ({
  key,
  label: format.label,
  platforms: format.platforms,
  width: format.width,
  height: format.height,
}));
