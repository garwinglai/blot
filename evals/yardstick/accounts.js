/**
 * The four test brands the yardstick plays. Test accounts only, never an owner's own account:
 * every run spends their credits and leaves conversations and drafts behind.
 *
 * A product is found by id when the account has a fixed one, else by title, since the seeded
 * service accounts make a fresh product id each time they are seeded.
 */
export const ACCOUNTS = {
  blot: { email: "garwing@blot.dev", productId: "5791ddc2-c3a1-42fe-a69a-428f15ddca5d", title: "Blot" },
  allbirds: { email: "research-e2e@blot.dev", productId: "ac828aaa-6113-4046-8ca7-d20de5be2cbe", title: "Merino Wool Runner" },
  northgate: { email: "service-e2e@blot.dev", title: "Ad Creative Shoot" },
  harbor: { email: "local-e2e@blot.dev", title: "Kitchen Remodel" },
};

/** The account's product as the composer's @-mention sends it: { id, title }. */
export async function productFor(admin, userId, account) {
  let q = admin.from("products").select("id, title").eq("user_id", userId);
  q = account.productId ? q.eq("id", account.productId) : q.eq("title", account.title);
  const { data } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) throw new Error(`${account.email} has no product "${account.title}"`);
  return data;
}

/** The account's most recent campaign on Meta, for the live-campaign scenarios. */
export async function liveCampaignFor(admin, userId) {
  const { data } = await admin.from("campaigns").select("id, name, status, meta_campaign_id")
    .eq("user_id", userId).not("meta_campaign_id", "is", null)
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) throw new Error("no campaign on Meta for the live-campaign scenarios");
  return data;
}
