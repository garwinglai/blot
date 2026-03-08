"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import GreetingIcon from "./HomeGreeting/GreetingIcon";
import { AGENTS, DEFAULT_AGENT } from "@/constants/agents";

const GREETINGS = {
  morning: ["Good morning", "Morning", "Rise and shine"],
  afternoon: ["Good afternoon", "Afternoon", "Hey there"],
  evening: ["Good evening", "Evening", "Hey there"],
  night: ["Working late", "Burning the midnight oil", "Night owl mode"],
  weekend: ["Happy weekend", "Weekend vibes", "Taking it easy"],
};

const DEFAULT_SUBTITLE = "What would you like to advertise today?";

export default function HomeGreeting({ userName, compact = false, agentType = DEFAULT_AGENT }) {
  const [greeting, setGreeting] = useState("");
  const [period, setPeriod] = useState("morning");

  useEffect(() => {
    const now = new Date();
    const hour = now.getHours();
    const day = now.getDay();

    let p;
    if (day === 0 || day === 6) {
      p = "weekend";
    } else if (hour >= 5 && hour < 12) {
      p = "morning";
    } else if (hour >= 12 && hour < 17) {
      p = "afternoon";
    } else if (hour >= 17 && hour < 22) {
      p = "evening";
    } else {
      p = "night";
    }

    setPeriod(p);
    const greetings = GREETINGS[p];
    setGreeting(greetings[Math.floor(Math.random() * greetings.length)]);
  }, []);

  const firstName = userName?.split(" ")[0] || "there";
  const agentConfig = AGENTS[agentType];
  const subtitle = agentConfig?.greeting
    ? `${agentConfig.greeting}, ${firstName}?`
    : DEFAULT_SUBTITLE;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className={`text-center ${compact ? "mb-6" : "mb-12"}`}
    >
      <h1 className={`font-light text-ink flex items-center justify-center gap-3 ${compact ? "text-2xl mb-2" : "text-4xl mb-3"}`}>
        <GreetingIcon period={period} compact={compact} />
        {greeting}, {firstName}
      </h1>
      <p className={compact ? "text-sm text-slate" : "text-lg text-slate"}>{subtitle}</p>
    </motion.div>
  );
}
