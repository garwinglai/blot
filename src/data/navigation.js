// Nav item configurations with their sub-pages
export const NAV_SECTIONS = {
  ads: {
    title: "Ads",
    items: [
      { label: "Analysis", href: "/ads/analysis", inProgress: true },
      { label: "Generator", href: "/ads/generator", comingSoon: true },
    ],
  },
  emails: {
    title: "Emails",
    items: [
      { label: "Leads", href: "/emails/leads", inProgress: true },
      { label: "Campaigns", href: "/emails/campaigns", inProgress: true },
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
