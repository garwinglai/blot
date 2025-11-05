"use client";

import AnimatedLumiLogo from "./AnimatedLumiLogo";

export default function LoadingBubble() {
  return (
    <div className="flex justify-start mb-4">
      <div>
        <AnimatedLumiLogo isLoading={true} />
      </div>
    </div>
  );
}
