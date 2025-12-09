/**
 * Analytics Platform Registry
 * 
 * Central registry for all supported analytics platforms.
 * Add new platforms here as they are implemented.
 */

// Future imports:
// import * as metaAds from './meta-ads/index.js';
// import * as googleAds from './google-ads/index.js';

/**
 * Analytics platform configurations
 */
export const analyticsPlatforms = {
  // Future platforms:
  // 'meta-ads': {
  //   id: 'meta-ads',
  //   name: 'Meta Ads',
  //   fetcher: metaAds.fetcher,
  //   metrics: metaAds.metrics,
  //   supportedMetrics: ['impressions', 'clicks', 'ctr', 'cpc', 'cpm', 'roas', 'conversions'],
  // },
  // 'google-ads': {
  //   id: 'google-ads',
  //   name: 'Google Ads',
  //   fetcher: googleAds.fetcher,
  //   metrics: googleAds.metrics,
  //   supportedMetrics: ['impressions', 'clicks', 'ctr', 'cpc', 'conversions', 'conversionValue'],
  // },
};

/**
 * Get analytics platform configuration by ID
 */
export function getAnalyticsPlatform(platformId) {
  return analyticsPlatforms[platformId] || null;
}

/**
 * Get all available analytics platforms
 */
export function getAvailableAnalyticsPlatforms() {
  return Object.keys(analyticsPlatforms);
}

/**
 * Check if an analytics platform is supported
 */
export function isAnalyticsPlatformSupported(platformId) {
  return platformId in analyticsPlatforms;
}

