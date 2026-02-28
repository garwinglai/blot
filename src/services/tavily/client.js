import { tavily } from "@tavily/core";

let tavilyClient = null;

/**
 * Get or create Tavily client singleton
 * @returns {import("@tavily/core").TavilyClient}
 */
export function getTavilyClient() {
  if (!tavilyClient) {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      throw new Error("TAVILY_API_KEY environment variable is not set");
    }
    tavilyClient = tavily({ apiKey });
  }
  return tavilyClient;
}
