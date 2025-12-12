"use client";

import { useState, useEffect } from "react";
import { motion } from "motion/react";

const GREETINGS = {
  morning: ["Good morning", "Morning", "Rise and shine"],
  afternoon: ["Good afternoon", "Afternoon", "Hey there"],
  evening: ["Good evening", "Evening", "Hey there"],
  night: ["Working late", "Burning the midnight oil", "Night owl mode"],
  weekend: ["Happy weekend", "Weekend vibes", "Taking it easy"],
};

const SUBTITLES = [
  "What can I help you create today?",
  "Ready to build something great?",
  "Let's make some marketing magic.",
  "What's on your mind?",
];

export default function HomeGreeting({ userName }) {
  const [greeting, setGreeting] = useState("");
  const [subtitle, setSubtitle] = useState("");

  useEffect(() => {
    const now = new Date();
    const hour = now.getHours();
    const day = now.getDay();

    // Determine time period
    let period;
    if (day === 0 || day === 6) {
      period = "weekend";
    } else if (hour >= 5 && hour < 12) {
      period = "morning";
    } else if (hour >= 12 && hour < 17) {
      period = "afternoon";
    } else if (hour >= 17 && hour < 22) {
      period = "evening";
    } else {
      period = "night";
    }

    const greetings = GREETINGS[period];
    setGreeting(greetings[Math.floor(Math.random() * greetings.length)]);
    setSubtitle(SUBTITLES[Math.floor(Math.random() * SUBTITLES.length)]);
  }, []);

  const firstName = userName?.split(" ")[0] || "there";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="text-center mb-12"
    >
      <h1 className="text-4xl font-light text-ink mb-3">
        {greeting}, {firstName}
      </h1>
      <p className="text-lg text-slate">{subtitle}</p>
    </motion.div>
  );
}
