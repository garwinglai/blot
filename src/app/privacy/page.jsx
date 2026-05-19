import { PrivacyPolicy } from "@/components/features/legal";

export const metadata = {
  title: "Privacy Policy | Blot",
  description: "Blot privacy policy and data handling practices.",
  openGraph: {
    title: "Privacy Policy | Blot",
    description: "Blot privacy policy and data handling practices.",
    url: "https://www.blot.dev/privacy",
    siteName: "Blot",
    type: "article",
    images: [{ url: "/logo/primary.png", width: 512, height: 512, alt: "Blot" }],
  },
};

export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
