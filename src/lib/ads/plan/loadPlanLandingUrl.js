import { getPlanLandingUrl, getPlanProduct } from "./planAccessors";

/**
 * The product page these ads send people to, read the way the builder reads it: the plan's
 * own link, else the product row's current one. A link the owner adds to the product after
 * the build reaches the launch checks and the push, the same as it shows on the Destination
 * field. Server only.
 */
export async function loadPlanLandingUrl({ supabase, userId, planData }) {
  const own = getPlanLandingUrl(planData);
  const productId = getPlanProduct(planData)?.product_id;
  if (own || !productId) return own || null;
  const { data } = await supabase
    .from("products")
    .select("id, title, product_url")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  return getPlanLandingUrl(planData, data ? [data] : []);
}
