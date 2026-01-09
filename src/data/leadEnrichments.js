/**
 * Lead Enrichment Templates and Configuration
 *
 * Templates provide pre-configured enrichment sets for common use cases.
 * Users can also customize columns for their specific needs.
 */

export const ENRICHMENT_TEMPLATES = {
  basic: {
    key: "basic",
    label: "Basic Contact",
    description: "Just the essentials",
    columns: ["email", "phone", "website", "location"],
  },
  outreach: {
    key: "outreach",
    label: "Full Outreach",
    description: "Everything for reaching out",
    columns: ["email", "phone", "website", "linkedin", "location", "description"],
  },
  research: {
    key: "research",
    label: "Research",
    description: "Learn about them first",
    columns: ["email", "website", "description", "industry", "employees", "location"],
  },
  social: {
    key: "social",
    label: "Social & PR",
    description: "Social profiles and media",
    columns: ["email", "website", "linkedin", "twitter", "description"],
  },
};

// All available enrichments for custom selection
export const ALL_ENRICHMENTS = [
  // Company name - always required
  {
    key: "company_name",
    label: "Company",
    format: "text",
    description: "Business or company name",
    required: true,
    category: "contact",
  },
  // Contact - ways to reach them
  {
    key: "email",
    label: "Email",
    format: "email",
    description: "Primary contact email",
    required: true,
    category: "contact",
  },
  {
    key: "phone",
    label: "Phone",
    format: "phone",
    description: "Phone number",
    category: "contact",
  },
  {
    key: "website",
    label: "Website",
    format: "url",
    description: "Website URL",
    category: "contact",
  },
  {
    key: "location",
    label: "Location",
    format: "text",
    description: "Address or city",
    category: "contact",
  },

  // Social - online presence
  {
    key: "linkedin",
    label: "LinkedIn",
    format: "url",
    description: "LinkedIn page",
    category: "social",
  },
  {
    key: "twitter",
    label: "Twitter/X",
    format: "url",
    description: "Twitter/X profile",
    category: "social",
  },
  {
    key: "instagram",
    label: "Instagram",
    format: "url",
    description: "Instagram profile",
    category: "social",
  },

  // Details - learn more about them
  {
    key: "description",
    label: "Description",
    format: "text",
    description: "What they do",
    category: "details",
  },
  {
    key: "industry",
    label: "Industry",
    format: "text",
    description: "Category or type",
    category: "details",
  },
  {
    key: "employees",
    label: "Size",
    format: "number",
    description: "Number of employees",
    category: "details",
  },
  {
    key: "founded",
    label: "Founded",
    format: "number",
    description: "Year started",
    category: "other",
  },
];

// Group enrichments by category for UI
export const ENRICHMENT_CATEGORIES = {
  contact: { label: "Contact" },
  social: { label: "Social" },
  details: { label: "Details" },
  other: { label: "Other" },
};

// Max results options
export const MAX_RESULTS_OPTIONS = [10, 25, 50, 100];

// Default max results
export const DEFAULT_MAX_RESULTS = 25;

/**
 * Get enrichments for a template
 * @param {string} templateKey - Template key
 * @returns {Array} Enrichment configs
 */
export function getTemplateEnrichments(templateKey) {
  const template = ENRICHMENT_TEMPLATES[templateKey];
  if (!template) return [];
  // Return full enrichment configs for the template's columns
  return ALL_ENRICHMENTS.filter(
    (e) => template.columns.includes(e.key) || e.required
  );
}

/**
 * Convert selected enrichment keys to enrichment configs
 * @param {Set|Array} selectedKeys - Selected enrichment keys
 * @returns {Array} Enrichment configs with key, label, description, format
 */
export function buildEnrichmentConfig(selectedKeys) {
  const keys = Array.isArray(selectedKeys) ? selectedKeys : Array.from(selectedKeys);
  return ALL_ENRICHMENTS.filter((e) => keys.includes(e.key) || e.required).map(
    (e) => ({
      key: e.key,
      label: e.label,
      description: e.description,
      format: e.format,
    })
  );
}

/**
 * Map verbose enrichment descriptions to short column headers
 * Used for UI display and CSV export headers
 * @param {string} description - Enrichment description from Exa
 * @returns {string} Short label for display
 */
export function getShortLabel(description) {
  const labelMap = {
    // Contact
    "primary contact email": "Email",
    "contact email": "Email",
    "phone number": "Phone",
    "website url": "Website",
    "address or city": "Location",
    // Social
    "linkedin page": "LinkedIn",
    linkedin: "LinkedIn",
    "twitter/x profile": "Twitter",
    twitter: "Twitter",
    "instagram profile": "Instagram",
    instagram: "Instagram",
    // Details
    "what they do": "Description",
    "category or type": "Industry",
    "number of employees": "Size",
    "year started": "Founded",
    "year founded": "Founded",
  };

  const lower = description?.toLowerCase() || "";
  for (const [key, label] of Object.entries(labelMap)) {
    if (lower.includes(key)) return label;
  }
  // Fallback: capitalize first word or truncate
  return description?.split(" ")[0] || "Column";
}
