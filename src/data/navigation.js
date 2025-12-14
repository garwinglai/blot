// Nav item configurations with their sub-pages
export const NAV_SECTIONS = {
  ads: {
    title: "Ads",
    items: [
      { label: "Analysis", href: "/ads/analysis", inProgress: true },
      { label: "Generator", href: "/ads/generator", comingSoon: true },
    ],
  },
  outreach: {
    title: "Outreach",
    items: [
      { label: "Leads", href: "/outreach/leads" },
      { label: "Campaigns", href: "/outreach/campaigns", comingSoon: true },
    ],
  },
  brand: {
    title: "Brand",
    items: [
      { label: "Brand Kit", href: "/brand/kit" },
      { label: "Assets", href: "/brand/assets" },
      { label: "Competitors", href: "/brand/competitors", comingSoon: true },
    ],
  },
};
