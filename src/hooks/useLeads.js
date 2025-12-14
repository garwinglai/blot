import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch user's leads and searches
 * @param {string|null} searchId - Optional search ID to filter leads
 * @returns {Object} SWR response with leads and searches
 */
export function useLeads(searchId = null) {
  const url = searchId
    ? `/api/leads?search_id=${searchId}`
    : "/api/leads";

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5000, // Reduced to allow faster revalidation after search completes
  });

  return {
    leads: data?.leads || [],
    searches: data?.searches || [],
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Create a new lead search
 * @param {Object} params - Search parameters
 * @param {string} params.query - Natural language search query
 * @param {Array} params.enrichments - Enrichment configs
 * @param {number} params.count - Number of results
 * @param {Function} mutate - SWR mutate function
 * @returns {Promise<Object>} Created search
 */
export async function createLeadSearch({ query, enrichments, count }, mutate) {
  const response = await fetch("/api/leads/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, enrichments, count }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Failed to create search");
  }

  // Revalidate leads list
  if (mutate) {
    mutate();
  }

  return data;
}

/**
 * Delete a single lead
 * @param {string} id - Lead ID
 * @param {Function} mutate - SWR mutate function
 */
export async function deleteLead(id, mutate) {
  const response = await fetch(`/api/leads/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Failed to delete lead");
  }

  if (mutate) {
    mutate();
  }
}

/**
 * Delete a search and all its leads
 * @param {string} id - Search ID
 * @param {Function} mutate - SWR mutate function
 */
export async function deleteLeadSearch(id, mutate) {
  const response = await fetch(`/api/leads/search/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Failed to delete search");
  }

  if (mutate) {
    mutate();
  }
}

/**
 * Rename a lead search
 * @param {string} id - Search ID
 * @param {string} name - New name
 * @param {Function} mutate - SWR mutate function
 */
export async function renameLeadSearch(id, name, mutate) {
  const response = await fetch(`/api/leads/search/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Failed to rename search");
  }

  if (mutate) {
    mutate();
  }
}

/**
 * Export leads as CSV
 * @param {string} searchId - Search ID (required)
 */
export function exportLeads(searchId) {
  if (!searchId) return;

  // Trigger download
  window.location.href = `/api/leads/export?search_id=${searchId}`;
}
