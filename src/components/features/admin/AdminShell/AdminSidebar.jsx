"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { motion } from "motion/react";
import {
  BookOpenIcon,
  ChartBarIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  ChevronDownIcon,
  FunnelIcon,
  GiftIcon,
  LightBulbIcon,
  SignalIcon,
  QueueListIcon,
  MegaphoneIcon,
  ScaleIcon,
  StarIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { getPlaybookSlugs } from "@/lib/admin/playbookRegistry";

const PLAYBOOK_ITEMS = getPlaybookSlugs();

export default function AdminSidebar() {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(true);
  // Collapsed by default — 16 sub-items is more nav than the rest of the admin
  // put together, and playbooks are a reference surface, not a daily one. Opens
  // on its own when you're actually inside a playbook.
  const isPlaybooksActive = pathname.startsWith("/admin/playbooks");
  const [playbooksOpen, setPlaybooksOpen] = useState(isPlaybooksActive);

  const activeSlug = pathname.split("/admin/playbooks/")[1] || null;

  return (
    <motion.nav
      animate={{ width: expanded ? 220 : 56 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="shrink-0 flex flex-col bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm py-3 px-1.5 overflow-hidden"
    >
      {/* Everyone who signed up, and how far they got */}
      <Link
        href="/admin/users"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/users") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/users") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <UsersIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Users</span>}
      </Link>

      {/* Everyone who opened /start, including the ones who never signed up */}
      <Link
        href="/admin/onboarding"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/onboarding") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/onboarding") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <FunnelIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Onboarding</span>}
      </Link>

      {/* Advertisers found in the Meta Ad Library, for outreach */}
      <Link
        href="/admin/prospects"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/prospects") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/prospects") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <MegaphoneIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Prospects</span>}
      </Link>

      {/* Revenue */}
      <Link
        href="/admin/revenue"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/revenue") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/revenue") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <ChartBarIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Revenue</span>}
      </Link>

      {/* AI cost by provider — for checking our numbers against real invoices */}
      <Link
        href="/admin/cogs"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/cogs") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/cogs") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <ScaleIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">AI cost</span>}
      </Link>

      {/* Manual credit grants and comped trial days */}
      <Link
        href="/admin/credits"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/credits") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/credits") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <GiftIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Usage</span>}
      </Link>

      {/* System health */}
      <Link
        href="/admin/health"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/health") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/health") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <SignalIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">System health</span>}
      </Link>

      {/* Logs */}
      <Link
        href="/admin/logs"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/logs") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/logs") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <QueueListIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Logs</span>}
      </Link>

      {/* What people asked for, told us, and reported */}
      <Link
        href="/admin/feedback"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/feedback") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/feedback") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <LightBulbIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Feedback</span>}
      </Link>

      {/* In-app testimonials */}
      <Link
        href="/admin/testimonials"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          pathname.startsWith("/admin/testimonials") ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {pathname.startsWith("/admin/testimonials") && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <StarIcon className="w-5 h-5 shrink-0" />
        {expanded && <span className="flex-1 text-left truncate">Testimonials</span>}
      </Link>

      {/* Playbooks directory. The row navigates like every other nav row; the
          chevron is the only thing that expands the list, so a collapsed section
          never hides the dashboard from you. */}
      <Link
        href="/admin/playbooks"
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          isPlaybooksActive ? "text-plum font-semibold" : "text-slate hover:text-ink"
        }`}
      >
        {isPlaybooksActive && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r bg-plum" />
        )}
        <BookOpenIcon className="w-5 h-5 shrink-0" />
        {expanded && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.1, duration: 0.15 }}
            className="flex-1 text-left truncate"
          >
            Playbooks
          </motion.span>
        )}
        {expanded && (
          <span
            role="button"
            tabIndex={0}
            aria-label={playbooksOpen ? "Collapse playbooks" : "Expand playbooks"}
            aria-expanded={playbooksOpen}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setPlaybooksOpen(!playbooksOpen);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              e.stopPropagation();
              setPlaybooksOpen(!playbooksOpen);
            }}
            className="shrink-0 -m-1 p-1 rounded hover:bg-coal/5"
          >
            <ChevronDownIcon
              className={`w-3.5 h-3.5 transition-transform ${playbooksOpen ? "" : "-rotate-90"}`}
            />
          </span>
        )}
      </Link>

      {/* Playbook sub-items */}
      {expanded && playbooksOpen && (
        <div className="ml-4 mt-0.5 max-h-[calc(100vh-200px)] overflow-y-auto">
          {PLAYBOOK_ITEMS.map((item) => (
            <Link
              key={item.slug}
              href={`/admin/playbooks/${item.slug}`}
              className={`block px-2.5 py-1.5 text-xs rounded-md transition-colors truncate ${
                activeSlug === item.slug
                  ? "text-ink font-medium bg-coal/5"
                  : "text-slate hover:text-ink hover:bg-coal/5"
              }`}
            >
              {item.name}
            </Link>
          ))}
        </div>
      )}

      <div className="flex-1" />
      <hr className="border-slate/15 my-1.5 mx-2" />

      {/* Expand/Collapse */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm text-slate hover:text-ink transition-colors"
      >
        {expanded ? (
          <ChevronLeftIcon className="w-5 h-5 shrink-0" />
        ) : (
          <ChevronRightIcon className="w-5 h-5 shrink-0" />
        )}
        {expanded && (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1, duration: 0.15 }}>
            Collapse
          </motion.span>
        )}
      </button>
    </motion.nav>
  );
}
