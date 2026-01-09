/**
 * Leads table utility functions
 */

import { getShortLabel } from "@/data/leadEnrichments";

/**
 * Generate table columns from search enrichment config
 */
export function generateColumns(search) {
  const companyColumn = { key: "company_name", label: "Company", format: "text" };

  if (search?.enrichment_config?.length) {
    const enrichmentCols = search.enrichment_config
      .filter((e) => e.key !== "company_name")
      .map((e) => ({
        key: e.key,
        enrichmentKey: e.key,
        label: e.label || getShortLabel(e.description),
        format: e.format,
      }));
    return [companyColumn, ...enrichmentCols];
  }

  return [companyColumn, { key: "email", label: "Email", format: "email" }];
}

/**
 * Filter and sort leads
 */
export function filterAndSortLeads(leads, searchQuery) {
  let result = [...leads];

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    result = result.filter(
      (l) =>
        l.title?.toLowerCase().includes(q) ||
        l.email?.toLowerCase().includes(q) ||
        l.url?.toLowerCase().includes(q) ||
        JSON.stringify(l.enrichments || {}).toLowerCase().includes(q)
    );
  }

  // Sort by newest
  result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return result;
}

/**
 * Paginate leads array
 */
export function paginateLeads(leads, currentPage, pageSize = 20) {
  const start = currentPage * pageSize;
  return leads.slice(start, start + pageSize);
}
