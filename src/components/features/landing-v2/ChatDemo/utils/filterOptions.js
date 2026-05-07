import { PRODUCT_LIBRARY, ASSET_LIBRARY, INTEGRATION_OPTIONS, MAX_OPTIONS } from "../constants";

const LIBRARY_BY_TYPE = {
  product: PRODUCT_LIBRARY,
  asset: ASSET_LIBRARY,
  integration: INTEGRATION_OPTIONS,
};

export function getFilteredOptions(type, filter) {
  const library = LIBRARY_BY_TYPE[type] || [];
  if (!filter) {
    return library.slice(0, MAX_OPTIONS);
  }
  return library
    .filter((item) => item.toLowerCase().startsWith(filter.toLowerCase()))
    .slice(0, MAX_OPTIONS);
}

export function getUserFilteredOptions(triggerType, filterText) {
  return getFilteredOptions(triggerType, filterText);
}
