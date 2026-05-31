import { fal } from "@fal-ai/client";

let configured = false;

/**
 * Configure and return the fal.ai client singleton.
 */
export function getFalClient() {
  if (!configured) {
    // Accept either name: local dev tends to use FAL_KEY; Vercel has FAL_API_KEY.
    const credentials = process.env.FAL_KEY || process.env.FAL_API_KEY;
    if (!credentials) {
      throw new Error("FAL_KEY (or FAL_API_KEY) environment variable is not set");
    }
    fal.config({ credentials });
    configured = true;
  }
  return fal;
}
