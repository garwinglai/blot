// Shared JIT token gateway (Canva, Shopify)
export { getValidToken, markIntegrationNeedsReconnect } from "./getValidToken";

// Shared token-expiry contract (null means never expires)
export { expiresAtIso, isTokenExpired } from "./tokenExpiry";

// Meta
export {
  createMetaClient,
  exchangeCodeForToken,
  exchangeEmbeddedSignupCode,
  getLongLivedToken,
  buildAuthUrl,
  filterAccessibleAdAccounts,
  extractGrantedBusinessIds,
} from "./meta";

// Shopify
export {
  validateShopDomain,
  buildShopifyAuthUrl,
  exchangeShopifyCode,
  revokeShopifyToken,
  createShopifyClient,
} from "./shopify";

// Canva
export {
  generatePKCE,
  buildCanvaAuthUrl,
  exchangeCanvaCode,
  revokeCanvaToken,
  encodeOAuthState,
  decodeOAuthState,
} from "./canva";

// Instagram (connects via the shared Meta app through Facebook Pages)
export {
  buildInstagramAuthUrl,
  exchangeInstagramCode,
  getLongLivedInstagramToken,
  fetchInstagramAccounts,
  encodeInstagramState,
  decodeInstagramState,
} from "./instagram";

// Google (future)
// export { ... } from "./google";

// LinkedIn (future)
// export { ... } from "./linkedin";
