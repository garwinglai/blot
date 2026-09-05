import { createAdminClient } from "@/services/database/admin";
import { gatherLeads } from "@/lib/admin/gatherLeads";
import OnboardingFunnel from "@/components/features/admin/OnboardingFunnel";

export const metadata = { title: "Onboarding | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const { funnel, people } = await gatherLeads(createAdminClient());
  return <OnboardingFunnel funnel={funnel} people={people} />;
}
