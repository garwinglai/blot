/**
 * [BUSINESS CONTEXT]: what Blot's chat knows about the business, from the same source the ad
 * writer reads (Business Context facts, the buyer, the voice, words to avoid, off-limits), plus the
 * few things its tools need (website, logo, brand color, and shared images when asked for).
 *
 * ⚠️ ONE SOURCE (owner call 2026-10-27). The chat used to get the old brand-kit summary: value
 * props, positioning, voice examples, visual style and ad guidance the owner can no longer see or
 * edit, and a broken typeface line, but not Business Context or Off-limits. So Blot talked from one
 * record and the ads were written from another. Now both read the facts the owner edits.
 */
import { buildBrandSection } from "@/lib/ads/campaignFlow/research/brandSection";
import { buildFactsSection } from "@/lib/ads/campaignFlow/research/factsSection";
import { renderClientBlock, renderClientSummary } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";
import { loadBusinessFacts } from "./businessFacts";

const MAX_ASSETS = 20;

/** A logo only when one is on file: the kit falls back to a homepage screenshot, never a logo. */
const realLogo = (assets = []) => assets.find((a) => a?.is_logo || a?.asset_category === "logo")?.source_url || null;

const primaryHex = (colors) => (Array.isArray(colors) ? (colors.find((c) => c?.role === "primary") || colors[0])?.hex : colors?.primary?.[0]?.hex) || null;

/**
 * The block, from the kit and the business's fact rows. Pure.
 * ⚠️ IMAGES ONLY ON ASK (step 2, 2026-10-31): up to 20 signed image links rode in every chat turn's
 * prompt whether or not anyone mentioned a picture. The chat prompt leaves them out; the brand
 * context tool passes `images: true` when Blot looks them up.
 */
// summary: the few lines plain chat thinks with (renderClientSummary), the facts left to the tools.
export function formatBusinessContext(kit, factRows = [], { images: withImages = false, summary = false } = {}) {
  if (!kit) return null;
  const sections = { brand: buildBrandSection(kit), facts: buildFactsSection(factRows) };
  const client = summary ? renderClientSummary(sections) : renderClientBlock(sections);
  const logo = realLogo(kit.assets);
  const color = primaryHex(kit.colors);
  const images = !withImages ? [] : (kit.assets || []).filter((a) => !a?.is_logo && a?.asset_category !== "logo").slice(0, MAX_ASSETS)
    .map((a) => (a.source_url ? `  - ${a.file_name} (${a.asset_category || "image"}): ![${a.file_name}](${a.source_url})` : `  - ${a.file_name} (${a.asset_category || "image"})`));
  const tools = [
    kit.website_url ? `Website: ${kit.website_url}` : null,
    logo ? `Logo:\n![logo](${logo})` : null,
    color ? `Brand color: ${color}` : null,
    images.length ? `Images they shared:\n${images.join("\n")}` : null,
  ].filter(Boolean);
  return [client, tools.length ? tools.join("\n") : null].filter(Boolean).join("\n\n") || null;
}

/** Reads the business's facts and renders the block. A failed read renders without them. */
export async function loadBusinessContext({ supabase, kit, images = false }) {
  if (!kit) return null;
  const rows = kit.business_id ? await loadBusinessFacts(supabase, { businessId: kit.business_id, productId: null }).catch(() => []) : [];
  return formatBusinessContext(kit, rows, { images });
}

/** Both renderings from one read: the full block, and plain chat's summary. */
export async function loadBusinessContexts({ supabase, kit }) {
  if (!kit) return { full: null, summary: null };
  const rows = kit.business_id ? await loadBusinessFacts(supabase, { businessId: kit.business_id, productId: null }).catch(() => []) : [];
  return { full: formatBusinessContext(kit, rows), summary: formatBusinessContext(kit, rows, { summary: true }) };
}
