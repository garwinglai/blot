"use client";

import AnimatedBlotLogo from "./AnimatedBlotLogo";

export default function LoadingBubble() {
  return (
    <div className="flex justify-start mb-4">
      <div>
        <AnimatedBlotLogo isLoading={true} />
      </div>
    </div>
  );
}
