/**
 * [THE PRODUCT] for a plain chat: what the ads are for, settled BEFORE any ideas.
 *
 * ⚠️ IDEAS BEFORE THE PRODUCT WERE IDEAS FOR NO PRODUCT (dogfood 2026-10-30, Allbirds). "give me
 * some ad ideas" with no product in focus came back as five angles across four products (Tree
 * Runner, SuperLight, socks), and the product was only asked once they said "make the first 2",
 * after the angles were picked. The draw-time check (resolveAdProduct) asked too late, so the same
 * rule now decides here, before the ideas, and the product's facts ride along so every angle is
 * about it. An empty catalog (a service, a business with no products) renders nothing.
 */
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { productForChat } from "../imageTools/resolveAdProduct";

const MAX_DESCRIPTION = 600;

const ASK_FIRST = "[THE PRODUCT] Not chosen yet, and they sell more than one. Before any ideas or ads, ask in one short line which product they are for (typing @ picks one), and stop. When their message already names one, use it. Every list of ideas is for one product.";

/** The block, from the settled product or the need to ask. Pure. */
export function renderProductBlock(state) {
  if (state?.needsProduct) return ASK_FIRST;
  const p = state?.product;
  if (!p?.title) return null;
  const description = String(p.description || "").replace(/\s+/g, " ").trim().slice(0, MAX_DESCRIPTION);
  return [
    `[THE PRODUCT] The ads in this chat are for ${p.title}${p.price ? `, ${p.price}` : ""}.${description ? ` ${description}` : ""}`,
    "Every angle is for this product: who buys it and why. When they name a different product, the ads are for that one.",
  ].join("\n");
}

/** Reads the state for a plain-chat turn. Never throws: a failed read renders nothing. */
export async function loadProductBlock(context) {
  try {
    const state = await productForChat(context);
    if (state.needsProduct) return renderProductBlock(state);
    if (!state.productId) return null;
    const product = await fetchProductGrounding(context.supabase, context.userId, state.productId);
    return renderProductBlock({ product });
  } catch {
    return null;
  }
}
