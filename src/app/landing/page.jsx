import { Suspense } from "react";
import { LandingPageV2 } from "@/components/features/landing-v2";

export const metadata = {
  title: "Blot — preview",
  robots: { index: false, follow: false },
};

export default function LandingV2() {
  return (
    <Suspense>
      <LandingPageV2 />
    </Suspense>
  );
}
