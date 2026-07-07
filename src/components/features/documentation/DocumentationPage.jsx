"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { SideNavLayout } from "@/components/layout";
import { GUIDES } from "./guides/registry";

export default function DocumentationPage() {
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState("overview");

  // Deep links (?tab=ads) land on a specific guide; anything unknown falls to Overview.
  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab && GUIDES.some((g) => g.slug === tab)) setActiveSection(tab);
  }, [searchParams]);

  const switchTab = (slug) => {
    setActiveSection(slug);
    const url = slug === "overview" ? "/documentation" : `/documentation?tab=${slug}`;
    window.history.replaceState(null, "", url);
  };

  const navItems = GUIDES.map((g) => ({
    label: g.label,
    section: g.slug,
    onClick: () => switchTab(g.slug),
  }));

  const active = GUIDES.find((g) => g.slug === activeSection) ?? GUIDES[0];
  const ActiveGuide = active.Component;

  return (
    <SideNavLayout navItems={navItems} activeSection={activeSection} title="Docs">
      <ActiveGuide />
    </SideNavLayout>
  );
}
