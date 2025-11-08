import { requireAuth } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import ProfileCard from "@/components/profile/ProfileCard";

const INFO_ITEMS = [
  { label: "Account details", text: "view your profile information and account settings." },
  { label: "Authentication", text: "see which provider you used to sign up (email or OAuth)." },
];

export default async function Profile() {
  const user = await requireAuth();
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return (
    <BackdashPageContainer>
      <PageHeader
        title="Profile"
        subtitle="View your account information."
        infoItems={INFO_ITEMS}
      />

      <ProfileCard user={user} />
    </BackdashPageContainer>
  );
}
