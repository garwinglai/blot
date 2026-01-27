// Nav item configurations with their sub-pages
export const NAV_SECTIONS = {
  ads: {
    title: "Ads",
    items: [
      { label: "Campaigns", href: "/ads/campaign" },
      { label: "Generator", href: "/ads/generator" },
      { label: "Gallery", href: "/ads/gallery" },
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
    ],
  },
};
