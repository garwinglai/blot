import { fal } from "@fal-ai/client";

let isConfigured = false;

/**
 * Initialize and return the fal.ai client
 * Configures credentials on first call
 */
export function getFalClient() {
  if (!isConfigured) {
    if (!process.env.FAL_API_KEY) {
      throw new Error("FAL_API_KEY environment variable is not set");
    }
    fal.config({ credentials: process.env.FAL_API_KEY });
    isConfigured = true;
  }
  return fal;
}
