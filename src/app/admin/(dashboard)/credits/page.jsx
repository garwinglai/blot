import { createAdminClient } from "@/services/database/admin";
import CreditsDashboard from "@/components/features/admin/CreditsDashboard";

export const metadata = { title: "Credits | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function CreditsPage() {
  const admin = createAdminClient();

  const [{ data: rows }, { data: profiles }] = await Promise.all([
    admin
      .from("user_credits")
      .select(
        "user_id, plan, balance, subscription_balance, subscription_status, auto_spend_purchased, created_at"
      )
      .order("created_at", { ascending: false }),
    admin.from("user_profiles").select("user_id, email, full_name"),
  ]);

  const profileByUser = {};
  for (const p of profiles || []) profileByUser[p.user_id] = p;

  const users = [];
  for (const row of rows || []) {
    const profile = profileByUser[row.user_id];
    let email = profile?.email || null;

    // A brand-new signup can have a credits row before their profile row lands.
    // Fall back to the auth record so the newest users — exactly the ones we're
    // most likely to be comping — never show up as an unidentifiable uuid.
    if (!email) {
      try {
        const { data } = await admin.auth.admin.getUserById(row.user_id);
        email = data?.user?.email || null;
      } catch {
        // Deleted user or lookup failure — fall through to the placeholder.
      }
    }

    users.push({
      userId: row.user_id,
      email: email || "—",
      name: profile?.full_name || null,
      plan: row.plan,
      subscriptionStatus: row.subscription_status,
      purchased: row.balance || 0,
      planCredits: row.subscription_balance || 0,
      // Mirrors purchased_held_back() in SQL. When true, credits added here sit
      // in the account but can't be spent until the user turns auto-spend on.
      heldBack:
        !row.auto_spend_purchased &&
        row.plan !== "free" &&
        ["active", "canceling"].includes(row.subscription_status),
      createdAt: row.created_at,
    });
  }

  // Recent manual grants, so the same screen answers "did that already go through".
  const { data: grants } = await admin
    .from("credit_ledger")
    .select("user_id, delta, metadata, created_at")
    .eq("reason", "grant_admin")
    .order("created_at", { ascending: false })
    .limit(25);

  const recent = (grants || []).map((g) => ({
    email: profileByUser[g.user_id]?.email || g.user_id,
    delta: g.delta,
    note: g.metadata?.note || null,
    grantedBy: g.metadata?.granted_by || null,
    createdAt: g.created_at,
  }));

  return <CreditsDashboard users={users} recent={recent} />;
}
