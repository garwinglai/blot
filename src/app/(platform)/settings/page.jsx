import { Suspense } from "react";
import { SettingsPage } from "@/components/features/settings";

export default function Settings() {
  return (
    <Suspense fallback={<div className="flex justify-center pt-24">Loading...</div>}>
      <SettingsPage />
    </Suspense>
  );
}
