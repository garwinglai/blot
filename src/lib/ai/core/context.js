/**
 * Context Builder for Mentions
 * Builds context strings from @assets, #brand
 */

/**
 * Build context from mentions
 * @param {Object} mentions - { assets: [...ids], brand: [...types] }
 * @param {Object} userData - User's assets, brand kit data
 * @returns {string} Context to inject into system prompt
 */
export function buildMentionContext(mentions, userData) {
  if (!mentions) return "";

  let context = "";

  // @ Assets
  if (mentions.assets?.length > 0 && userData.assets?.length > 0) {
    context += "\n## Referenced Assets\n";
    mentions.assets.forEach(assetId => {
      const asset = userData.assets.find(a => a.id === assetId);
      if (asset) {
        context += `- @${asset.file_name}: ${asset.file_type} (${asset.mime_type})\n`;
      }
    });
  }

  // # Brand
  if (mentions.brand?.length > 0 && userData.brandKit) {
    mentions.brand.forEach(type => {
      const brandKit = userData.brandKit;

      if (type === 'colors' && brandKit.colors?.length) {
        context += "\n## Brand Colors\n";
        brandKit.colors.forEach((c, index) => {
          const name = c.name || `Color ${index + 1}`;
          context += `- ${name}: ${c.hex}${c.opacity < 1 ? ` (${Math.round(c.opacity * 100)}% opacity)` : ''}\n`;
        });
      }

      if (type === 'voice' && brandKit.voice?.length) {
        context += "\n## Brand Voice\n";
        context += `Tone: ${brandKit.voice.join(", ")}\n`;
      }

      if (type === 'typography' && brandKit.typography) {
        context += "\n## Brand Typography\n";
        const typo = brandKit.typography;
        if (typo.mode === 'fonts' && typo.values?.length) {
          context += `Fonts: ${typo.values.join(", ")}\n`;
        } else if (typo.mode === 'styles' && typo.values?.length) {
          context += `Styles: ${typo.values.join(", ")}\n`;
        }
      }
    });
  }

  return context;
}
