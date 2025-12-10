"use client";

import Link from "next/link";
import { PageTransition } from "@/components/ui";

export default function SideNavLayout({ children, navItems = [], title = "" }) {
  return (
    <PageTransition>
      <div className="flex min-h-[calc(100vh-4rem)]">
        {/* Side Navigation */}
        <aside className="w-64 border-r border-slate/20 px-4 py-8">
          {title && (
            <h1 className="text-lg font-semibold text-ink mb-6 px-3">{title}</h1>
          )}
          <nav className="space-y-1">
            {navItems.map((item) => (
              <Link
                key={item.label}
                href={item.comingSoon ? "#" : item.href}
                className={`block px-3 py-2 text-sm rounded-md transition-colors ${
                  item.comingSoon
                    ? "text-slate/50 cursor-not-allowed"
                    : "text-ink hover:bg-ink/5 hover:text-plum"
                }`}
              >
                {item.label}
                {item.comingSoon && (
                  <span className="ml-2 text-xs text-slate/50">(soon)</span>
                )}
              </Link>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 px-8 py-8">{children}</main>
      </div>
    </PageTransition>
  );
}
