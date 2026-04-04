"use client";

import { motion } from "motion/react";
import BlobbyHeader from "./BlobbyHeader";
import WelcomePrompts from "./WelcomePrompts";

export default function WelcomeMessage({ userName, onSelectPrompt }) {
  const firstName = userName?.split(" ")[0] || "there";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="text-center max-w-xl mx-auto"
    >
      <BlobbyHeader />
      <h1 className="text-2xl font-light text-ink mb-2">
        Hey {firstName} — meet Blot.
      </h1>
      <p className="text-slate text-sm mb-8 max-w-md mx-auto leading-relaxed">
        Your AI Chief Marketing Officer. Blot plans, creates, and optimizes
        your paid ads — so every dollar you spend works harder.
      </p>

      <div className="mt-6">
        <WelcomePrompts onSelectPrompt={onSelectPrompt} />
      </div>
    </motion.div>
  );
}
