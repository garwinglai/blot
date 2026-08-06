import { createAdminClient } from "@/services/database/admin";
import TestimonialsDashboard from "@/components/features/admin/TestimonialsDashboard";

export const metadata = { title: "Testimonials | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function TestimonialsPage() {
  const admin = createAdminClient();

  // Every row, not just submitted ones. The rows that were prompted and never
  // answered are the conversion denominator, and they're the only way to tell
  // "nobody is being asked" apart from "everybody is saying no".
  const { data: rows } = await admin
    .from("testimonials")
    .select(
      "id, user_id, rating, body, consent_public, incentivized, credits_granted, trigger_reason, first_prompted_at, last_dismissed_at, dismiss_count, submitted_at"
    )
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .order("first_prompted_at", { ascending: false });

  // Emails one at a time, matching the referrals route. Volume here is tiny by
  // construction — one row per user, ever — so a batch lookup isn't worth it.
  const testimonials = [];
  for (const row of rows || []) {
    let email = "—";
    try {
      const { data } = await admin.auth.admin.getUserById(row.user_id);
      if (data?.user?.email) email = data.user.email;
    } catch {
      // Deleted user or lookup failure — leave the placeholder.
    }
    testimonials.push({ ...row, email });
  }

  return <TestimonialsDashboard testimonials={testimonials} />;
}
