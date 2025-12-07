import { ASSET_LIBRARY, BRANDING_OPTIONS, MAX_ASSET_OPTIONS } from "../constants";

/**
 * Get filtered assets based on filter text
 * @param {string} filter - Filter text to match against asset names
 * @returns {string[]} - Filtered array of asset names
 */
export function getFilteredAssets(filter) {
  if (!filter) {
    return ASSET_LIBRARY.slice(0, MAX_ASSET_OPTIONS);
  }
  return ASSET_LIBRARY.filter((asset) =>
    asset.toLowerCase().startsWith(filter.toLowerCase())
  ).slice(0, MAX_ASSET_OPTIONS);
}

/**
 * Get filtered options for user typing autocomplete
 * @param {string} triggerType - 'asset' or 'branding'
 * @param {string} filterText - Text to filter by
 * @returns {string[]} - Filtered options
 */
export function getUserFilteredOptions(triggerType, filterText) {
  if (triggerType === "branding") {
    if (!filterText) return BRANDING_OPTIONS;
    return BRANDING_OPTIONS.filter((opt) =>
      opt.toLowerCase().startsWith(filterText.toLowerCase())
    );
  } else {
    return getFilteredAssets(filterText);
  }
}
