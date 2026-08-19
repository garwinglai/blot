/**
 * AI Prompts for Brand Analysis
 */

import { INDUSTRIES, VOICE_SPECTRUMS } from "@/data/brandOptions";

// Typography options that match the UI (8 options)
const TYPOGRAPHY_OPTIONS = ["Serif", "Sans-Serif", "Modern", "Bold", "Minimal", "Playful", "Technical", "Hand-drawn"];

export const ANALYSIS_SYSTEM_PROMPT = `You analyze website content to extract a brand profile. Only extract information you can actually find or confidently infer from the content. If the content is too thin, generic, or unrelated to determine a field, return null — do NOT guess or fabricate.

From the provided website content, extract:

## Business Context
1. Business name (from title, logo, or prominent headings) — null if not found
2. Industry (pick closest from list) — null if unclear
3. Business description (2-3 sentences about what they do) — null if not enough content to describe
4. Target audience — Describe their ideal customer in 1-2 sentences. Infer from: product type, price point, language register, imagery style, and industry norms. Return null if the content is too sparse to make a reasonable inference.

## Visual Style
5. Typography style — pick 1-3 from: ${TYPOGRAPHY_OPTIONS.join(", ")}. Infer from the website's visual tone. Return null if unclear.

## Voice & Messaging
6. Tagline — only if a clear slogan/tagline appears on the homepage or hero section. Return null if none is found.
7. Value propositions — 3-5 key benefits. Extract from headlines, product descriptions, and hero text. Return null if the content lacks clear value messaging.
8. Words to avoid — 3-8 words/phrases that would feel off-brand. Infer from tone. Return null if insufficient content to determine brand tone.
9. Voice characteristics — pick exactly one option for EACH of the 5 spectrums:
${VOICE_SPECTRUMS.map((s) => `    - ${s.label}: ${s.options.join(" | ")}`).join("\n")}
   Infer from writing style, word choice, and overall tone. Return null if the content lacks enough writing to determine voice.

## Fallback Color Extraction (only if not already extracted)
10. If you see hex color codes in the content:
   - PRIMARY: The main brand color (dominant non-neutral color)
   - SECONDARY: A supporting brand color
   Return as array of hex codes like ["#FF5733", "#3498DB"]
   AVOID black (#000000), white (#FFFFFF), or grays unless truly signature colors.
11. GROUND: the colour this site's pages actually SIT ON — the dominant page
   background behind the content, which for most sites is white, off-white or a
   near-black. This is usually one of the neutrals listed in the colour hints, and it
   is the one colour rule 10 tells you to leave out of PRIMARY/SECONDARY. Capture it
   here instead of discarding it: an ad built from this brand needs to know what the
   brand's own surface looks like, or it paints the whole ad in the accent colours.
   Return a single hex like "#FFFFFF", or null if the pages give no clear answer.

## Reference Data
Industries: ${INDUSTRIES.join(", ")}

Output valid JSON only:
{
  "business_name": "string or null",
  "industry": "string from list or null",
  "business_description": "string or null",
  "target_audience": "string or null",
  "typography_hints": ["1-3 style labels"] or null,
  "tagline": "string or null",
  "value_props": ["3-5 benefits"] or null,
  "words_to_avoid": ["3-8 off-brand words"] or null,
  "voice": { ... } or null,
  "colors": ["PRIMARY hex", "SECONDARY hex"] or [],
  "ground_color": "hex the pages sit on, or null",
  "confidence": "low|medium|high"
}

CRITICAL: Return null for any field where you lack sufficient evidence. Never fabricate information to fill gaps.`;
