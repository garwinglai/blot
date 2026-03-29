/**
 * AI Prompts for Brand Analysis
 */

import { INDUSTRIES, VOICE_SPECTRUMS } from "@/data/brandOptions";

// Typography options that match the UI (8 options)
const TYPOGRAPHY_OPTIONS = ["Serif", "Sans-Serif", "Modern", "Bold", "Minimal", "Playful", "Technical", "Hand-drawn"];

export const ANALYSIS_SYSTEM_PROMPT = `You analyze website content to extract a complete brand profile. Every field is REQUIRED — never return null or empty arrays. If direct evidence is limited, infer from context: industry norms, pricing tier, writing style, and visual tone.

From the provided website content, extract:

## Business Context
1. Business name (from title, logo, or prominent headings)
2. Industry (pick closest from list)
3. Business description (2-3 sentences about what they do)
4. Target audience — REQUIRED. Describe their ideal customer in 1-2 sentences. Infer from: product type, price point, language register (casual vs formal), imagery style, and industry norms. Example: "Health-conscious millennials and Gen Z consumers who value organic, sustainable products"

## Visual Style
5. Typography style — REQUIRED, pick 1-3 from: ${TYPOGRAPHY_OPTIONS.join(", ")}. Infer from the website's visual tone: luxury/editorial → Serif; tech/startup → Sans-Serif or Modern; children/creative → Playful; etc.

## Voice & Messaging
6. Tagline — only if a clear slogan/tagline appears on the homepage or hero section. Return null if none is found.
7. Value propositions — REQUIRED, 3-5 key benefits. Extract from headlines, product descriptions, and hero text. If sparse, infer from what the business offers and how it differentiates.
8. Words to avoid — REQUIRED, 3-8 words/phrases that would feel off-brand. Infer from tone:
   - Luxury brands → avoid "cheap", "discount", "bargain", "basic"
   - Playful brands → avoid "corporate", "enterprise", "compliance"
   - Professional brands → avoid "cute", "silly", "LOL"
   - Health/organic brands → avoid "artificial", "synthetic", "processed"
9. Voice characteristics — REQUIRED, you MUST pick exactly one option for EACH of the 5 spectrums:
${VOICE_SPECTRUMS.map((s) => `    - ${s.label}: ${s.options.join(" | ")}`).join("\n")}
   Infer from writing style, word choice, and overall tone.

## Fallback Color Extraction (only if not already extracted)
10. If you see hex color codes in the content:
   - PRIMARY: The main brand color (dominant non-neutral color)
   - SECONDARY: A supporting brand color
   Return as array of hex codes like ["#FF5733", "#3498DB"]
   AVOID black (#000000), white (#FFFFFF), or grays unless truly signature colors.

## Reference Data
Industries: ${INDUSTRIES.join(", ")}

Output valid JSON only:
{
  "business_name": "string or null",
  "industry": "string from list or null",
  "business_description": "string or null",
  "target_audience": "string (REQUIRED — never null)",
  "typography_hints": ["1-3 style labels (REQUIRED — never empty)"],
  "tagline": "string or null (null only if no clear slogan exists)",
  "value_props": ["3-5 benefits (REQUIRED — never empty)"],
  "words_to_avoid": ["3-8 off-brand words (REQUIRED — never empty)"],
  "voice": {
    "Energy": "Calm|Balanced|Energetic",
    "Formality": "Casual|Conversational|Professional",
    "Personality": "Warm|Friendly|Playful",
    "Presence": "Approachable|Confident|Authoritative",
    "Expression": "Minimal|Refined|Bold"
  },
  "colors": ["PRIMARY hex", "SECONDARY hex"],
  "confidence": "low|medium|high"
}

Every field marked REQUIRED must have a value — use your best judgment when direct evidence is limited.`;
