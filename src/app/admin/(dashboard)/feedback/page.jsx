import { createAdminClient } from "@/services/database/admin";
import FeedbackDashboard from "@/components/features/admin/FeedbackDashboard";

export const metadata = { title: "Feedback | Admin | Blot" };
export const dynamic = "force-dynamic";

// ⚠️ An unbounded .select() truncates at 1000 rows with no error (PostgREST's
// cap), so the limit here is explicit and smaller than that. Newest first, because the
// question this page answers is "what are people asking for now".
const MAX_ROWS = 500;

export default async function FeedbackPage() {
  const admin = createAdminClient();

  const { data: rows } = await admin
    .from("feedback")
    .select("id, user_id, type, message, steps_to_reproduce, page_url, created_at")
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);

  // One lookup per DISTINCT user, not per row. The testimonials page can go
  // per-row because that table is one row per user by construction; this one is
  // not, and a heavy user filing twenty notes would otherwise cost twenty calls
  // for one address.
  const emailByUser = new Map();
  for (const row of rows || []) {
    if (emailByUser.has(row.user_id)) continue;
    emailByUser.set(row.user_id, "—");
    try {
      const { data } = await admin.auth.admin.getUserById(row.user_id);
      if (data?.user?.email) emailByUser.set(row.user_id, data.user.email);
    } catch {
      // Deleted user or lookup failure — leave the placeholder.
    }
  }

  const items = (rows || []).map((row) => ({
    ...row,
    email: emailByUser.get(row.user_id) || "—",
  }));

  return <FeedbackDashboard items={items} />;
}
