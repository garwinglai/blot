/**
 * Platform Registry
 * 
 * Central registry for all supported social media platforms.
 * Add new platforms here as they are implemented.
 */

import * as x from './x/index.js';

/**
 * Platform configurations
 */
export const platforms = {
  x: {
    ...x.platformInfo,
    executor: x.xExecutorAgent,
    generateSchedule: x.generatePostSchedule,
  },
  // Future platforms:
  // linkedin: { ... },
  // meta: { ... },
  // instagram: { ... },
};

/**
 * Get platform configuration by ID
 */
export function getPlatform(platformId) {
  return platforms[platformId] || null;
}

/**
 * Get all available platforms
 */
export function getAvailablePlatforms() {
  return Object.keys(platforms);
}

/**
 * Check if a platform is supported
 */
export function isPlatformSupported(platformId) {
  return platformId in platforms;
}

