import { Suspense } from "react";
import { DocumentationPage } from "@/components/features/documentation";

export default function Documentation() {
  return (
    <Suspense fallback={<div className="flex justify-center pt-24">Loading...</div>}>
      <DocumentationPage />
    </Suspense>
  );
}
