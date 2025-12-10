"use client";

import { CenteredLayout } from "@/components/features/platform";
import ChatInput from "./ChatInput";

export default function HomePage() {
  const handleSubmit = (message) => {
    console.log("Submitted:", message);
  };

  return (
    <CenteredLayout>
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6">
        <div className="w-full max-w-2xl">
          <ChatInput onSubmit={handleSubmit} />
        </div>
      </div>
    </CenteredLayout>
  );
}
