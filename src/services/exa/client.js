import Exa from "exa-js";

let exaClient = null;

/**
 * Get singleton Exa client instance
 * @returns {Exa} Exa client
 */
export function getExaClient() {
  if (!exaClient) {
    if (!process.env.EXA_API_KEY) {
      throw new Error("EXA_API_KEY environment variable is not set");
    }
    exaClient = new Exa(process.env.EXA_API_KEY);
  }
  return exaClient;
}
