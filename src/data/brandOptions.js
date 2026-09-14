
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
