import { Suspense } from "react";
import { LandingPage } from "@/components/features/landing";

export default function Home() {
  return (
    <Suspense>
      <LandingPage />
    </Suspense>
  );
}
