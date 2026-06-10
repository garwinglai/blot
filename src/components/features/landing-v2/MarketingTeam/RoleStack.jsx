"use client";

import { motion } from "motion/react";
import {
  LightBulbIcon,
  SwatchIcon,
  MegaphoneIcon,
  PresentationChartLineIcon,
  ArrowDownIcon,
} from "@heroicons/react/24/outline";
import { MARKETING_TEAM } from "@/content/landing-v2";

const ICONS = {
  lightbulb: LightBulbIcon,
  swatch: SwatchIcon,
  megaphone: MegaphoneIcon,
  chart: PresentationChartLineIcon,
};

// The agency-replacement value stack: four roles → Blot, one chat.
export default function RoleStack() {
  const { roles, agencyPrice } = MARKETING_TEAM;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5 }}
      className="flex flex-col items-center gap-5"
    >
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {roles.map((r) => {
          const Icon = ICONS[r.icon];
          return (
            <span
              key={r.id}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate/20 bg-paper text-[13px] font-medium text-ink"
            >
              <Icon className="w-4 h-4 text-plum/70" />
              {r.label}
            </span>
          );
        })}
      </div>

      <p className="text-sm text-slate">
        An agency bills{" "}
        <span className="text-ink font-semibold line-through decoration-apricot/70 decoration-2">
          {agencyPrice}
        </span>{" "}
        for these four.
      </p>

      <ArrowDownIcon className="w-5 h-5 text-slate/40" />

      <span className="inline-flex items-center px-5 py-2.5 rounded-full bg-coal text-cream text-sm font-semibold">
        Blot, in one chat
      </span>
    </motion.div>
  );
}
