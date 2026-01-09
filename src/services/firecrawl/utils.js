/**
 * Firecrawl Extraction Utilities
 * Schema and prompt builders for data extraction
 */

// Schema mapping with detailed descriptions for better extraction
const SCHEMA_MAPPING = {
  email: {
    type: "string",
    description: "Primary business contact email. Check contact page, footer, about page. Format: email@domain.com",
  },
  phone: {
    type: "string",
    description: "Business phone number with country code if available. Check header, footer, contact page.",
  },
  website: { type: "string", description: "Main website URL" },
  linkedin: {
    type: "string",
    description: "LinkedIn company page URL. Check footer social links or about page.",
  },
  twitter: {
    type: "string",
    description: "Twitter/X profile URL. Check footer social links.",
  },
  instagram: {
    type: "string",
    description: "Instagram profile URL. Check footer social links.",
  },
  description: {
    type: "string",
    description: "1-2 sentence description of what the company does. Check homepage hero, about page, or meta description.",
  },
  industry: {
    type: "string",
    description: "Business industry or category (e.g., SaaS, E-commerce, Healthcare, Marketing)",
  },
  location: {
    type: "string",
    description: "Company headquarters city and country. Format: 'City, Country'. Check footer or contact page.",
  },
  founded: {
    type: "number",
    description: "Year the company was founded. Check about page or footer.",
  },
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
    required: ["company_name"],
  };
}

/**
 * Build system prompt for extraction context
 */
export function buildSystemPrompt() {
  return `You are extracting business contact information from company websites.

Instructions:
- Be thorough: check the homepage, contact page, about page, and footer
- For email: prefer business/sales emails over support@
- For social links: look in the footer or header navigation
- For location: use format "City, Country" (e.g., "San Francisco, USA")
- Only return null if the information truly cannot be found

Quality matters more than speed.`;
}

/**
 * Build extraction prompt based on enrichments
 */
export function buildExtractionPrompt(enrichments) {
  const fields = enrichments.map((e) => e.label || e.key || e).join(", ");
  return `Extract the following company information: company name, ${fields}.

Check multiple pages if needed - the contact page and footer often have contact details.
For social media links, check the footer area.
Return accurate information only - use null for fields you cannot find.`;
}
