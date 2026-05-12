import { Suspense } from "react";
import { LandingPageV2 } from "@/components/features/landing-v2";

export default function Home() {
  return (
    <Suspense>
      <LandingPageV2 />
    </Suspense>
  );
}
