import { fal } from "@fal-ai/client";

let configured = false;

/**
 * Configure and return the fal.ai client singleton.
 */
export function getFalClient() {
  if (!configured) {
    if (!process.env.FAL_KEY) {
      throw new Error("FAL_KEY environment variable is not set");
    }
    fal.config({ credentials: process.env.FAL_KEY });
    configured = true;
  }
  return fal;
}
