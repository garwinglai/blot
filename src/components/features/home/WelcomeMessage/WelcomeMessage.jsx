"use client";

import { motion } from "motion/react";
import BlobbyHeader from "./BlobbyHeader";
import { WelcomeChecklist } from "../GettingStartedChecklist";

export default function WelcomeMessage({ userName, checklist, onMarkComplete, onLeaveWelcome }) {
  const firstName = userName?.split(" ")[0] || "there";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="text-center max-w-xl mx-auto"
    >
      <BlobbyHeader reserveTrailSpace trailSteps={2} />
      <h1 className="text-2xl font-light text-ink mb-2">
        Hey {firstName}, I'm Blot.
      </h1>
      <p className="text-slate text-sm mb-8 max-w-md mx-auto leading-relaxed">
        Your AI Advertising Copilot. Tell me what you need, and I got you.
      </p>

      <div className="mt-6">
        <WelcomeChecklist
          checklist={checklist}
          onMarkComplete={onMarkComplete}
          onLeaveWelcome={onLeaveWelcome}
        />
      </div>
    </motion.div>
  );
}
