/**
 * Transform Exa item enrichments from array to object keyed by enrichmentId
 * @param {Object} item - Exa webset item
 * @param {string} userId - User ID for lead record
 * @param {string} searchId - Search ID for lead record
 * @returns {Object} Transformed lead record ready for DB insert
 */
export function transformExaItemToLead(item, userId, searchId) {
  const enrichmentsArr = item.enrichments || [];

  // Convert array to object keyed by enrichmentId for reliable lookup
  const enrichmentsObj = {};
  for (const e of enrichmentsArr) {
    enrichmentsObj[e.enrichmentId] = {
      format: e.format,
      result: e.result,
      status: e.status,
      reasoning: e.reasoning,
    };
  }

  // Extract common fields for easy querying (find by format)
  const emailEnrichment = enrichmentsArr.find((e) => e.format === "email");
  const phoneEnrichment = enrichmentsArr.find((e) => e.format === "phone");
  const websiteEnrichment = enrichmentsArr.find(
    (e) =>
      e.format === "url" &&
      e.enrichmentId !==
        enrichmentsArr.find(
          (x) => x.format === "url" && x.result?.[0]?.includes("linkedin")
        )?.enrichmentId
  );

  return {
    user_id: userId,
    search_id: searchId,
    exa_item_id: item.id,
    url: item.url || websiteEnrichment?.result?.[0] || null,
    title: item.title || "Unknown Company",
    email: emailEnrichment?.result?.[0] || null,
    phone: phoneEnrichment?.result?.[0] || null,
    enrichments: enrichmentsObj,
    verified: item.verified || false,
  };
}

/**
 * Transform multiple Exa items to lead records
 * @param {Array} items - Array of Exa webset items
 * @param {string} userId - User ID for lead records
 * @param {string} searchId - Search ID for lead records
 * @returns {Array} Array of transformed lead records ready for DB insert
 */
export function transformExaItemsToLeads(items, userId, searchId) {
  return items.map((item) => transformExaItemToLead(item, userId, searchId));
}
