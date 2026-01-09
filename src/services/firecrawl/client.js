import { FirecrawlClient } from "@mendable/firecrawl-js";

let firecrawlClient = null;

/**
 * Get or create Firecrawl client singleton
 * Uses v2 client (FirecrawlClient) for proper API compatibility
 * @returns {FirecrawlClient} Firecrawl client instance
 */
export function getFirecrawlClient() {
  if (!firecrawlClient) {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    if (!apiKey) {
      throw new Error("FIRECRAWL_API_KEY environment variable is not set");
    }
    firecrawlClient = new FirecrawlClient({ apiKey });
  }
  return firecrawlClient;
}
