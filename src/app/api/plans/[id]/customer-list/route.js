/**
 * POST /api/plans/:id/customer-list — swap which customer_lists row a plan
 * uses for its audience targeting. Updates ad-set custom_audiences /
 * excluded_custom_audiences across every ad-set structure on the plan
 * (v4 flat, first-wave v5, strategist-v5 nested) and the conversation's
 * working_draft.user_inputs.customer_list_choice so any future strategist
 * rebuild picks the new choice up.
 *
 * Scope (V1): swap-only. We replace audience IDs by ROLE — past_customers,
 * lookalike_1pct, value_based_seed — so a list with the same roles maps
 * cleanly. Roles the new list doesn't have are left unchanged (the user can
 * resolve by regenerating the plan). Removal / cold-prospecting requires a
 * separate flow.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const ROLE_TO_LIST_FIELD = {
  past_customers: "past_customers_audience_id",
  lookalike_1pct: "lookalike_audience_id",
  value_based_seed: "value_based_audience_id",
};

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { customer_list_id: newListId } = await request.json();
    if (!newListId || typeof newListId !== "string") {
      return NextResponse.json({ error: "customer_list_id is required" }, { status: 400 });
    }

    const { data: plan, error: planErr } = await supabase
      .from("campaign_plans")
      .select("id, plan_data, status, conversation_id")
      .eq("id", id).eq("user_id", user.id).single();
    if (planErr || !plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    if (plan.status === "pushed") {
      return NextResponse.json({ error: "Plan is live on Meta and can no longer be edited" }, { status: 409 });
    }

    const { data: newList, error: listErr } = await supabase
      .from("customer_lists")
      .select("id, name, past_customers_audience_id, lookalike_audience_id, value_based_audience_id")
      .eq("id", newListId).eq("user_id", user.id).single();
    if (listErr || !newList) return NextResponse.json({ error: "Customer list not found" }, { status: 404 });

    const nextPlanData = swapAudiences(plan.plan_data || {}, newList);

    const { data: updated, error: updateErr } = await supabase
      .from("campaign_plans")
      .update({ plan_data: nextPlanData, updated_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", user.id)
      .select("*").single();
    if (updateErr) {
      console.error("[plans/customer-list]", updateErr);
      return NextResponse.json({ error: "Failed to update plan" }, { status: 500 });
    }

    if (plan.conversation_id) {
      await updateConversationChoice(supabase, plan.conversation_id, user.id, newListId);
    }

    return NextResponse.json({ plan: updated });
  } catch (err) {
    console.error("[plans/customer-list]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

function swapAudiences(planData, newList) {
  const next = { ...planData };
  if (Array.isArray(next.ad_sets)) next.ad_sets = next.ad_sets.map((a) => mapAdSet(a, newList));
  if (Array.isArray(next.audience?.ad_sets)) {
    next.audience = { ...next.audience, ad_sets: next.audience.ad_sets.map((a) => mapAdSet(a, newList)) };
  }
  if (Array.isArray(next.campaigns)) {
    next.campaigns = next.campaigns.map((c) => ({
      ...c,
      ad_sets: Array.isArray(c.ad_sets) ? c.ad_sets.map((a) => mapAdSet(a, newList)) : c.ad_sets,
    }));
  }
  return next;
}

function mapAdSet(adSet, newList) {
  const t = adSet?.targeting || {};
  return {
    ...adSet,
    targeting: {
      ...t,
      custom_audiences: mapRefs(t.custom_audiences, newList),
      excluded_custom_audiences: mapRefs(t.excluded_custom_audiences, newList),
    },
  };
}

function mapRefs(refs, newList) {
  if (!Array.isArray(refs)) return refs;
  return refs.map((ref) => {
    const field = ROLE_TO_LIST_FIELD[ref?.role];
    const nextId = field ? newList[field] : null;
    if (!nextId) return ref;
    return {
      ...ref,
      id: nextId,
      name: `${newList.name || "Customers"} — ${roleSuffix(ref.role)}`,
    };
  });
}

function roleSuffix(role) {
  if (role === "past_customers") return "Past Customers";
  if (role === "lookalike_1pct") return "1% Lookalike";
  if (role === "value_based_seed") return "Value-Based Seed";
  return role;
}

async function updateConversationChoice(supabase, conversationId, userId, newListId) {
  const { data: conv } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId).eq("user_id", userId).maybeSingle();
  const metadata = conv?.metadata || {};
  const workingDraft = metadata.working_draft || {};
  const userInputs = workingDraft.user_inputs || {};
  const nextMetadata = {
    ...metadata,
    working_draft: {
      ...workingDraft,
      user_inputs: { ...userInputs, customer_list_choice: newListId },
    },
  };
  await supabase
    .from("conversations")
    .update({ metadata: nextMetadata })
    .eq("id", conversationId).eq("user_id", userId);
}
