import LeftNavMenu from "@/components/nav/LeftNavMenu";
import { requireAuth } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";

export default async function BackDashLayout({ children }) {
  // Protect this layout - redirect to sign-in if not authenticated
  const user = await requireAuth();

  // Check if user has completed onboarding
  const supabase = await createClient();
  const { data: userProfile } = await supabase
    .from("user_profiles")
    .select("onboarding_completed")
    .eq("user_id", user.id)
    .single();

  // Redirect to onboarding if not completed
  if (!userProfile?.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <div className="flex h-full bg-bg-light">
      {/* Left Navigation Menu */}
      <div
        className="bg-bg-dark flex-shrink-0 h-full shadow-[4px_0_12px_rgba(0,0,0,0.03)]"
        style={{ width: "240px" }}
      >
        <LeftNavMenu />
      </div>

      {/* Vertical Divider */}
      <div className="w-px bg-neutral-dark/5" />

      {/* Main Settings Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

