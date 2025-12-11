/**
 * Figma API Service
 * Handles all Figma API interactions for the integration
 */

const FIGMA_API_BASE = "https://api.figma.com/v1";
const FIGMA_OAUTH_BASE = "https://www.figma.com/oauth";

/**
 * Build the Figma OAuth authorization URL
 */
export function buildFigmaAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: process.env.FIGMA_CLIENT_ID,
    redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL}/api/integrations/figma/callback`,
    scope: "file_content:read file_metadata:read current_user:read",
    state,
    response_type: "code",
  });

  return `${FIGMA_OAUTH_BASE}?${params.toString()}`;
}

/**
 * Exchange authorization code for access token
 */
export async function exchangeCodeForToken(code) {
  const response = await fetch("https://api.figma.com/v1/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: process.env.FIGMA_CLIENT_ID,
      client_secret: process.env.FIGMA_CLIENT_SECRET,
      redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL}/api/integrations/figma/callback`,
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to exchange code: ${error}`);
  }

  return response.json();
}

/**
 * Refresh an expired access token
 */
export async function refreshAccessToken(refreshToken) {
  const response = await fetch("https://api.figma.com/v1/oauth/refresh", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: process.env.FIGMA_CLIENT_ID,
      client_secret: process.env.FIGMA_CLIENT_SECRET,
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to refresh token: ${error}`);
  }

  return response.json();
}

/**
 * Get current Figma user info
 */
export async function getFigmaUser(accessToken) {
  const response = await fetch(`${FIGMA_API_BASE}/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error("Failed to get Figma user");
  }

  return response.json();
}

/**
 * Get styles from a Figma file
 */
export async function getFigmaFileStyles(accessToken, fileKey) {
  const response = await fetch(`${FIGMA_API_BASE}/files/${fileKey}/styles`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to get file styles: ${error}`);
  }

  return response.json();
}

/**
 * Get full file data (for extracting style definitions)
 */
export async function getFigmaFile(accessToken, fileKey) {
  console.log("[Figma] Fetching file:", fileKey);
  console.log("[Figma] Token prefix:", accessToken?.substring(0, 20) + "...");

  const response = await fetch(`${FIGMA_API_BASE}/files/${fileKey}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  console.log("[Figma] Response status:", response.status);
  console.log("[Figma] Response headers:", Object.fromEntries(response.headers.entries()));

  if (!response.ok) {
    const error = await response.text();
    console.error("[Figma] Error response:", error);

    if (response.status === 403) {
      throw new Error(`Access denied to file. Make sure you have view access to this Figma file and it's not in a restricted team.`);
    }
    if (response.status === 404) {
      throw new Error(`File not found. Check that the Figma URL is correct.`);
    }
    throw new Error(`Failed to get file (${response.status}): ${error}`);
  }

  return response.json();
}

/**
 * Convert Figma RGBA to hex color
 */
function rgbaToHex(color) {
  const r = Math.round((color.r || 0) * 255);
  const g = Math.round((color.g || 0) * 255);
  const b = Math.round((color.b || 0) * 255);

  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`.toUpperCase();
}

/**
 * Extract color styles from file data
 * First tries published styles, then falls back to extracting unique colors from the document
 */
export function extractColorsFromFile(fileData) {
  const colors = [];
  const styles = fileData.styles || {};

  // Find all FILL style nodes (published styles)
  const fillStyleIds = Object.entries(styles)
    .filter(([_, style]) => style.styleType === "FILL")
    .map(([id, style]) => ({ id, name: style.name }));

  // Track raw colors found (for fallback)
  const rawColors = new Map(); // hex -> { hex, opacity, count }

  // Search document for nodes with styles or raw fills
  function searchNode(node) {
    // Check for published fill styles
    if (node.styles?.fill) {
      const styleInfo = fillStyleIds.find((s) => s.id === node.styles.fill);
      if (styleInfo && node.fills && node.fills[0]) {
        const fill = node.fills[0];
        if (fill.type === "SOLID" && fill.color) {
          if (!colors.find((c) => c.name === styleInfo.name)) {
            colors.push({
              name: styleInfo.name,
              hex: rgbaToHex(fill.color),
              opacity: fill.opacity ?? 1,
            });
          }
        }
      }
    }

    // Also collect raw fills for fallback (when no published styles)
    if (node.fills && Array.isArray(node.fills)) {
      node.fills.forEach((fill) => {
        if (fill.type === "SOLID" && fill.color && fill.visible !== false) {
          const hex = rgbaToHex(fill.color);
          // Skip near-white and near-black common colors
          if (hex !== "#FFFFFF" && hex !== "#000000") {
            const existing = rawColors.get(hex);
            if (existing) {
              existing.count++;
            } else {
              rawColors.set(hex, {
                hex,
                opacity: fill.opacity ?? 1,
                count: 1,
              });
            }
          }
        }
      });
    }

    // Recurse into children
    if (node.children) {
      node.children.forEach(searchNode);
    }
  }

  if (fileData.document) {
    searchNode(fileData.document);
  }

  // If no published styles found, use most common raw colors
  if (colors.length === 0 && rawColors.size > 0) {
    console.log("[Figma] No published color styles, extracting raw colors...");
    const sortedRawColors = Array.from(rawColors.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Take top 10 most used colors

    sortedRawColors.forEach((color, index) => {
      colors.push({
        name: `Color ${index + 1}`,
        hex: color.hex,
        opacity: color.opacity,
      });
    });
  }

  return colors;
}

/**
 * Extract typography styles from file data
 * First tries published styles, then falls back to extracting unique fonts from the document
 */
export function extractTypographyFromFile(fileData) {
  const typography = [];
  const styles = fileData.styles || {};

  // Find all TEXT style nodes (published styles)
  const textStyleIds = Object.entries(styles)
    .filter(([_, style]) => style.styleType === "TEXT")
    .map(([id, style]) => ({ id, name: style.name }));

  // Track raw typography found (for fallback)
  const rawTypography = new Map(); // key -> { ...style, count }

  // Search document for nodes with styles or raw text
  function searchNode(node) {
    // Check for published text styles
    if (node.styles?.text) {
      const styleInfo = textStyleIds.find((s) => s.id === node.styles.text);
      if (styleInfo && node.style) {
        if (!typography.find((t) => t.name === styleInfo.name)) {
          typography.push({
            name: styleInfo.name,
            fontFamily: node.style.fontFamily,
            fontWeight: node.style.fontWeight,
            fontSize: node.style.fontSize,
            lineHeight: node.style.lineHeightPx || node.style.lineHeightPercent,
            letterSpacing: node.style.letterSpacing,
          });
        }
      }
    }

    // Also collect raw text styles for fallback (when no published styles)
    if (node.type === "TEXT" && node.style) {
      const { fontFamily, fontWeight, fontSize } = node.style;
      if (fontFamily && fontSize) {
        const key = `${fontFamily}-${fontWeight || 400}-${Math.round(fontSize)}`;
        const existing = rawTypography.get(key);
        if (existing) {
          existing.count++;
        } else {
          rawTypography.set(key, {
            fontFamily,
            fontWeight: fontWeight || 400,
            fontSize: Math.round(fontSize),
            lineHeight: node.style.lineHeightPx || node.style.lineHeightPercent,
            letterSpacing: node.style.letterSpacing,
            count: 1,
          });
        }
      }
    }

    // Recurse into children
    if (node.children) {
      node.children.forEach(searchNode);
    }
  }

  if (fileData.document) {
    searchNode(fileData.document);
  }

  // If no published styles found, use most common raw typography
  if (typography.length === 0 && rawTypography.size > 0) {
    console.log("[Figma] No published text styles, extracting raw typography...");
    const sortedRawTypography = Array.from(rawTypography.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Take top 10 most used text styles

    sortedRawTypography.forEach((style) => {
      // Generate a descriptive name based on the font properties
      const weightName = getWeightName(style.fontWeight);
      const name = `${style.fontFamily} ${weightName} ${style.fontSize}px`;
      typography.push({
        name,
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
      });
    });
  }

  return typography;
}

/**
 * Convert numeric font weight to name
 */
function getWeightName(weight) {
  const weights = {
    100: "Thin",
    200: "ExtraLight",
    300: "Light",
    400: "Regular",
    500: "Medium",
    600: "SemiBold",
    700: "Bold",
    800: "ExtraBold",
    900: "Black",
  };
  return weights[weight] || "Regular";
}

/**
 * Check if token is expired and refresh if needed
 */
export async function ensureValidToken(integration, supabase) {
  const now = new Date();
  const expiresAt = new Date(integration.token_expires_at);

  // If token expires in less than 5 minutes, refresh it
  if (expiresAt.getTime() - now.getTime() < 5 * 60 * 1000) {
    try {
      const tokenData = await refreshAccessToken(integration.refresh_token);

      // Calculate new expiry time (Figma tokens last ~2 hours)
      const newExpiresAt = new Date(
        Date.now() + (tokenData.expires_in || 7200) * 1000
      );

      // Update in database
      await supabase
        .from("user_integrations")
        .update({
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token || integration.refresh_token,
          token_expires_at: newExpiresAt.toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", integration.id);

      return tokenData.access_token;
    } catch (error) {
      console.error("Failed to refresh token:", error);
      throw new Error("Session expired. Please reconnect Figma.");
    }
  }

  return integration.access_token;
}
