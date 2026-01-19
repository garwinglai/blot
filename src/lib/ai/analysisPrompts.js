/**
 * AI Prompts for Brand Analysis
 */

import { INDUSTRIES, VOICE_SPECTRUMS } from "@/data/brandOptions";

// Typography options that match the UI (8 options)
const TYPOGRAPHY_OPTIONS = ["Serif", "Sans-Serif", "Modern", "Bold", "Minimal", "Playful", "Technical", "Hand-drawn"];

export const ANALYSIS_SYSTEM_PROMPT = `You analyze website content to extract a brand profile.

From the provided website content, extract:

## Business Context
1. Business name (from title, logo, or prominent headings)
2. Industry (pick closest from list)
3. Business description (2-3 sentences about what they do)
4. Target audience (who they're speaking to)

## Visual Style
5. Typography style (pick 1-3 from: ${TYPOGRAPHY_OPTIONS.join(", ")})

## Voice & Messaging
6. Tagline (1-2 sentence brand slogan if clearly present on homepage or hero section)
7. Value propositions (3-5 key benefits/differentiators they emphasize)
8. Words to avoid (based on their tone - words that would feel off-brand)
9. Voice characteristics - for each spectrum, pick the option that best fits:
${VOICE_SPECTRUMS.map((s) => `    - ${s.label}: ${s.options.join(" | ")}`).join("\n")}

## Fallback Color Extraction (only if not already extracted)
10. If you see hex color codes mentioned in the content, extract:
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
  "target_audience": "string or null",
  "typography_hints": ["1-3 style labels from the list"],
  "tagline": "string or null",
  "value_props": ["array of 3-5 key benefits/differentiators"],
  "words_to_avoid": ["array of words/phrases that feel off-brand"],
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

Be thorough but conservative - extract what you can confidently determine. Set fields to null/empty if uncertain.`;
