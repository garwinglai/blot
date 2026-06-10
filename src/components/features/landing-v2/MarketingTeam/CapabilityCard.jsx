"use client";

import { motion } from "motion/react";
import {
  MagnifyingGlassIcon,
  GlobeAltIcon,
  RocketLaunchIcon,
  BookmarkIcon,
} from "@heroicons/react/24/outline";

const ICONS = {
  search: MagnifyingGlassIcon,
  globe: GlobeAltIcon,
  rocket: RocketLaunchIcon,
  bookmark: BookmarkIcon,
};

export default function CapabilityCard({ icon, title, body, index }) {
  const Icon = ICONS[icon];

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.45, delay: index * 0.06 }}
      className="bg-paper border border-slate/20 rounded-xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="w-10 h-10 rounded-lg bg-plum/10 flex items-center justify-center mb-4">
        <Icon className="w-5 h-5 text-plum" />
      </div>
      <h4 className="text-base font-semibold text-ink">{title}</h4>
      <p className="mt-1.5 text-sm text-slate leading-relaxed">{body}</p>
    </motion.div>
  );
}
