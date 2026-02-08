"use client";

import Link from "next/link";
import { Dropdown } from "@/components/ui";
import { GlowUnderline } from "./NavLink";

export default function BreadcrumbNavItem({ parentTitle, childLabel, items, parentHref, onParentClick }) {
  return (
    <div className="relative flex items-center">
      {onParentClick ? (
        <button
          type="button"
          onClick={onParentClick}
          className="text-sm text-ink hover:text-slate transition-colors"
        >
          {parentTitle}
        </button>
      ) : parentHref ? (
        <Link href={parentHref} className="text-sm text-ink hover:text-slate transition-colors">
          {parentTitle}
        </Link>
      ) : (
        <Dropdown title={parentTitle} items={items} />
      )}

      {/* Separator + Child label slide in together */}
      <span className="flex items-center nav-breadcrumb-animate">
        <span className="mx-1.5 text-slate text-sm">:</span>

        {/* Child label with glow effect - wrapped for underline positioning */}
        <span className="relative">
          <span className="nav-glow-text text-sm">{childLabel}</span>
          <GlowUnderline />
        </span>
      </span>
    </div>
  );
}
