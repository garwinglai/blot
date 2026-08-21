import { createClient } from "@/services/database/server";
import { NextResponse } from "next/server";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ visible: false });

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("onboarding_completed, getting_started")
    .eq("user_id", user.id)
    .single();

  if (!profile?.onboarding_completed) {
    return NextResponse.json({ visible: false });
  }

  const gs = profile.getting_started || {};
  if (gs.dismissed || gs.completed_at) {
    return NextResponse.json({ visible: false, dismissed: !!gs.dismissed, completed_at: gs.completed_at });
  }

  // Compute item completion — parallel queries
  const results = await Promise.allSettled([
    supabase.from("business_profiles").select("id").eq("user_id", user.id).single(),
    supabase.from("campaign_plans").select("id").eq("user_id", user.id).limit(1),
    supabase.from("user_integrations").select("platform, ad_account_id, metadata").eq("user_id", user.id).eq("is_active", true),
    supabase.from("assets").select("id").eq("user_id", user.id).limit(1),
  ]);

  const businessProfile = results[0].status === "fulfilled" ? results[0].value.data : null;
  const campaigns = results[1].status === "fulfilled" ? results[1].value.data : [];
  const integrations = results[2].status === "fulfilled" ? results[2].value.data : [];
  const userAssets = results[3].status === "fulfilled" ? results[3].value.data : [];

  // A Meta row alone isn't a usable connection. When the user grants OAuth but
  // has no ad accounts, the callback still inserts a row (ad_account_id null,
  // setup_required true) so Settings can walk them through Events Manager.
  // Counting that as "connected" checks the box on a connection Blot can't
  // actually spend through. Onboarding no longer asks for Meta at all, so this
  // check is what actually gets the user connected: it keeps the checklist item
  // open until Settings → Integrations produces a spendable account.
  const metaConnected = integrations.some(
    (i) => i.platform === "meta" && i.ad_account_id && !i.metadata?.setup_required
  );

  const hasOnboardingAssets = userAssets?.length > 0;

  // first_campaign_created: derive from plans by default, but honor an explicit
  // false set by the dev reset button so it can be unchecked without deleting
  // the user's campaign_plans data.
  const firstCampaignCreated = gs.first_campaign_created === false
    ? false
    : (campaigns?.length > 0 || gs.first_campaign_created === true);

  const items = {
    brand_kit_reviewed: !!gs.brand_kit_reviewed,
    meta_connected: metaConnected,
    assets_uploaded: !!gs.assets_uploaded,
    has_onboarding_assets: hasOnboardingAssets,
    products_reviewed: !!gs.products_reviewed,
    website_analyzed: !!gs.website_analyzed,
    // The three panels the welcome tour walks the user through that had no
    // flag of their own. Marked when the tour (or the pill) opens them.
    plans_viewed: !!gs.plans_viewed,
    ads_viewed: !!gs.ads_viewed,
    research_viewed: !!gs.research_viewed,
    first_campaign_created: firstCampaignCreated,
    campaign_analyzed: !!gs.campaign_analyzed,
  };

  // campaign_analyzed only counts toward all-complete once Meta is connected,
  // since the item is only surfaced after the connection.
  const allComplete = items.brand_kit_reviewed && items.meta_connected && items.assets_uploaded && items.products_reviewed
    && items.plans_viewed && items.ads_viewed && items.research_viewed
    && items.first_campaign_created && items.campaign_analyzed;
  if (allComplete && !gs.completed_at) {
    await supabase.from("user_profiles").update({
      getting_started: { ...gs, completed_at: new Date().toISOString() },
    }).eq("user_id", user.id);
  }

  return NextResponse.json({
    visible: true,
    items,
    all_complete: allComplete,
    dismissed: false,
    completed_at: allComplete ? new Date().toISOString() : null,
    integrations: { meta: metaConnected },
  });
}

export async function POST(request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Allowlist fields
  const update = {};
  if (body.dismissed === true) update.dismissed = true;
  if (body.completed_at) update.completed_at = body.completed_at;
  if (body.brand_kit_reviewed === true) update.brand_kit_reviewed = true;
  if (body.assets_uploaded === true) update.assets_uploaded = true;
  if (body.products_reviewed === true) update.products_reviewed = true;
  if (body.website_analyzed === true) update.website_analyzed = true;
  if (body.plans_viewed === true) update.plans_viewed = true;
  if (body.ads_viewed === true) update.ads_viewed = true;
  if (body.research_viewed === true) update.research_viewed = true;
  if (body.first_campaign_created === true) update.first_campaign_created = true;
  if (body.campaign_analyzed === true) update.campaign_analyzed = true;

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  const merged = { ...(profile?.getting_started || {}), ...update };

  const { error } = await supabase
    .from("user_profiles")
    .update({ getting_started: merged })
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  return NextResponse.json({ success: true });
}
