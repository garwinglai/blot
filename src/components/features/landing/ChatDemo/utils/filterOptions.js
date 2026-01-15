import {
  ASSET_LIBRARY,
  INTEGRATION_OPTIONS,
  MAX_ASSET_OPTIONS,
  MAX_INTEGRATION_OPTIONS,
} from "../constants";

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
 * Get filtered integrations based on filter text
 * @param {string} filter - Filter text to match against integration names
 * @returns {string[]} - Filtered array of integration names
 */
export function getFilteredIntegrations(filter) {
  if (!filter) {
    return INTEGRATION_OPTIONS.slice(0, MAX_INTEGRATION_OPTIONS);
  }
  return INTEGRATION_OPTIONS.filter((integration) =>
    integration.toLowerCase().startsWith(filter.toLowerCase())
  ).slice(0, MAX_INTEGRATION_OPTIONS);
}

/**
 * Get filtered options for user typing autocomplete
 * @param {string} triggerType - 'asset' or 'integration'
 * @param {string} filterText - Text to filter by
 * @returns {string[]} - Filtered options
 */
export function getUserFilteredOptions(triggerType, filterText) {
  if (triggerType === "integration") {
    return getFilteredIntegrations(filterText);
  } else {
    return getFilteredAssets(filterText);
  }
}
