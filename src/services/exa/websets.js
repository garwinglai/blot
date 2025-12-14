import { getExaClient } from "./client";

/**
 * Create a new webset with search and enrichments
 * @param {Object} params
 * @param {string} params.query - Natural language search query
 * @param {number} [params.count=50] - Number of results to return
 * @param {Array} params.enrichments - Array of enrichment configs
 * @param {string} [params.entityType="company"] - Entity type to search for
 * @returns {Promise<Object>} Created webset with enrichmentConfigs containing IDs
 */
export async function createWebset({
  query,
  count = 50,
  enrichments,
  entityType = "company",
}) {
  const exa = getExaClient();

  const websetConfig = {
    search: {
      query,
      count,
      entity: { type: entityType },
    },
  };

  // Create webset with search
  const webset = await exa.websets.create(websetConfig);

  // Add enrichments if provided and capture their IDs
  const enrichmentConfigs = [];
  if (enrichments && enrichments.length > 0) {
    for (const enrichment of enrichments) {
      const result = await exa.websets.enrichments.create(webset.id, {
        description: enrichment.description,
        format: enrichment.format,
      });
      // Store the enrichmentId along with the config
      enrichmentConfigs.push({
        id: result.id,
        description: enrichment.description,
        format: enrichment.format,
      });
    }
  }

  return { ...webset, enrichmentConfigs };
}

/**
 * Get webset status and details
 * @param {string} websetId - Webset ID
 * @returns {Promise<Object>} Webset details
 */
export async function getWebset(websetId) {
  const exa = getExaClient();
  return await exa.websets.get(websetId);
}

/**
 * Get items from a webset
 * @param {string} websetId - Webset ID
 * @returns {Promise<Array>} Array of webset items
 */
export async function getWebsetItems(websetId) {
  const exa = getExaClient();
  const response = await exa.websets.items.list(websetId);
  return response.data || [];
}

/**
 * Delete a webset
 * @param {string} websetId - Webset ID
 * @returns {Promise<void>}
 */
export async function deleteWebset(websetId) {
  const exa = getExaClient();
  return await exa.websets.delete(websetId);
}

/**
 * Cancel a running webset
 * @param {string} websetId - Webset ID
 * @returns {Promise<void>}
 */
export async function cancelWebset(websetId) {
  const exa = getExaClient();
  return await exa.websets.cancel(websetId);
}
