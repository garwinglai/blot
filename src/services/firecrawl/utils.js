/**
 * Firecrawl Extraction Utilities
 * Schema and prompt builders for data extraction
 */

// Schema mapping for enrichment types
const SCHEMA_MAPPING = {
  email: { type: "string", description: "Primary business contact email address" },
  phone: { type: "string", description: "Business phone number" },
  website: { type: "string", description: "Main website URL" },
  linkedin: { type: "string", description: "LinkedIn company page URL" },
  twitter: { type: "string", description: "Twitter/X profile URL" },
  instagram: { type: "string", description: "Instagram profile URL" },
  description: { type: "string", description: "Brief description of what the company does" },
  industry: { type: "string", description: "Business industry or category" },
  employees: { type: "number", description: "Approximate number of employees" },
  location: { type: "string", description: "Company headquarters location (City, Country)" },
  founded: { type: "number", description: "Year the company was founded" },
};

/**
 * Build JSON schema for extraction based on selected enrichments
 */
export function buildExtractionSchema(enrichments) {
  const properties = {
    company_name: { type: "string", description: "The company or business name" },
  };

  for (const enrichment of enrichments) {
    const key = enrichment.key || enrichment;
    if (SCHEMA_MAPPING[key]) {
      properties[key] = SCHEMA_MAPPING[key];
    }
  }

  return {
    type: "object",
    properties,
    required: ["company_name", "email"],
  };
}

/**
 * Build extraction prompt based on enrichments
 */
export function buildExtractionPrompt(enrichments) {
  const fields = enrichments.map((e) => e.label || e.key || e).join(", ");
  return `Extract company information from this business website.
Find: company name, ${fields}.
For location, use format "City, Country" (e.g., "New York, USA").
Focus on finding accurate contact information like email and phone.
If information is not clearly available on the page, return null for that field.`;
}
