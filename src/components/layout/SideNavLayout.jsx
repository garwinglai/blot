"use client";

import Link from "next/link";
import { PageTransition } from "@/components/ui";

function GlowSidebar() {
  return <span className="w-0.5 h-4 mr-2 bg-plum rounded-full shrink-0" />;
}

export default function SideNavLayout({
  children,
  navItems = [],
  title = "",
  activeSection = null,
}) {
  return (
    <PageTransition>
      <div className="flex justify-center min-h-[calc(100vh-4rem)] pt-12">
        {/* Centered container - 50% width on large screens */}
        <div className="w-full max-w-5xl">
          <div className="flex items-stretch">
            {/* Side Navigation */}
            <aside className="w-48 shrink-0 px-4 sticky top-12 self-start">
              {title ? (
                <h1 className="text-xl font-semibold text-ink mb-6 px-3">{title}</h1>
              ) : (
                <div className="text-xl mb-6 invisible" aria-hidden="true">&nbsp;</div>
              )}
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const isActive = item.section === activeSection;

                  // Coming Soon items are not clickable
                  if (item.comingSoon) {
                    return (
                      <div
                        key={item.label}
                        className="px-3 py-2 text-base text-slate"
                      >
                        <span>{item.label}</span>
                        <span className="block border border-silver text-slate text-xs px-2 py-0.5 rounded-md whitespace-nowrap w-fit mt-1">
                          Coming Soon
                        </span>
                      </div>
                    );
                  }

                  // Support both href navigation and onClick handlers
                  const Component = item.onClick ? "button" : Link;
                  const props = item.onClick
                    ? { onClick: item.onClick, type: "button" }
                    : { href: item.href };

                  return (
                    <Component
                      key={item.label}
                      {...props}
                      className={`relative block px-3 py-2 text-base transition-colors text-left w-full ${
                        isActive
                          ? "font-semibold"
                          : "text-ink hover:text-slate"
                      }`}
                    >
                      <span className="flex items-center">
                        {isActive && <GlowSidebar />}
                        {isActive ? (
                          <span className="text-plum font-semibold">{item.label}</span>
                        ) : (
                          item.label
                        )}
                      </span>
                      {item.badge && (
                        <span className="block border border-apricot text-apricot text-xs px-2 py-0.5 rounded-md whitespace-nowrap w-fit mt-1">
                          {item.badge}
                        </span>
                      )}
                    </Component>
                  );
                })}
              </nav>
            </aside>

            {/* Divider - stretches to match tallest column */}
            <div className="w-px bg-slate/20 shrink-0" />

            {/* Main Content - mirrors aside structure for alignment */}
            <main className="flex-1 pl-8 pr-4">
              {/* Spacer matches title height + margin so first content row lines up with first nav row */}
              <div className="text-xl mb-6 invisible" aria-hidden="true">&nbsp;</div>
              {/* Content area - py-2 matches nav item padding */}
              <div className="py-2">{children}</div>
            </main>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
