"use client";

import { motion } from "motion/react";
import WelcomeIntro from "./WelcomeIntro";
import WelcomeTip from "./WelcomeTip";
import WelcomeConfetti from "./WelcomeConfetti";
import { WelcomeChecklist } from "../GettingStartedChecklist";

/**
 * Greeting across the top, then the checklist holding the center of the block
 * with the tip floated into the left gutter beside it. The tip is absolutely
 * positioned rather than in the flow so it doesn't eat the list's width.
 *
 * Below 66rem of panel there is no gutter to float into, so the tip falls back
 * above the list. Measured off the home panel container, not the viewport, so
 * the layout reacts to the panel actually narrowing.
 *
 * The -mt-12 is optical centering. BlobbyHeader reserves 80px of layout height
 * above Blottie for the blob trail, so a mathematically centered block reads as
 * sitting low: the eye centers on the solid content and discounts the faint
 * blobs. Pulling back ~60% of that reserved space splits the difference.
 */
export default function WelcomeMessage({ userName, checklist, onMarkComplete, onLeaveWelcome }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="max-w-xl mx-auto -mt-12"
    >
      <WelcomeConfetti />
      <WelcomeIntro userName={userName} className="mb-8" />

      <div className="relative">
        <WelcomeTip className="mb-5 w-full @[66rem]/idle:absolute @[66rem]/idle:top-0 @[66rem]/idle:right-full @[66rem]/idle:mr-6 @[66rem]/idle:mb-0 @[66rem]/idle:w-48" />
        <WelcomeChecklist
          checklist={checklist}
          onMarkComplete={onMarkComplete}
          onLeaveWelcome={onLeaveWelcome}
        />
      </div>
    </motion.div>
  );
}
