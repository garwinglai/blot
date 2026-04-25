// Visual style tags for brand aesthetics
export const VISUAL_STYLE_TAGS = [
  { id: "minimal", label: "Minimal" },
  { id: "bold", label: "Bold" },
  { id: "playful", label: "Playful" },
  { id: "elegant", label: "Elegant" },
  { id: "modern", label: "Modern" },
  { id: "vintage", label: "Vintage" },
  { id: "organic", label: "Organic" },
  { id: "geometric", label: "Geometric" },
  { id: "warm", label: "Warm" },
  { id: "cool", label: "Cool" },
];

// Industry options for business context — single source of truth is
// playbooks/industriesMeta.js. This re-export keeps existing consumers
// working while they migrate to importing from industriesMeta directly.
// "Other" is intentionally absent — Meta compliance routing requires a
// specific industry; the picker forces a real choice + lets the user
// add a note in business_description for edge cases.
import { INDUSTRIES as INDUSTRIES_META } from "@/playbooks/industriesMeta";
export const INDUSTRIES = INDUSTRIES_META.map((i) => i.label);

// Voice spectrums for brand tone (moved from BrandVoiceSection)
export const VOICE_SPECTRUMS = [
  { label: "Energy", options: ["Calm", "Balanced", "Energetic"] },
  { label: "Formality", options: ["Casual", "Conversational", "Professional"] },
  { label: "Personality", options: ["Warm", "Friendly", "Playful"] },
  { label: "Presence", options: ["Approachable", "Confident", "Authoritative"] },
  { label: "Expression", options: ["Minimal", "Refined", "Bold"] },
];
