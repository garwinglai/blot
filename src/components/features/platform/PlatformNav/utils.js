import { NAV_SECTIONS } from "@/data/navigation";

// Extract breadcrumb info from pathname
export function getActiveBreadcrumb(pathname) {
  const segments = pathname.split("/").filter(Boolean);

  // Special case: /home/[id] (chat conversation)
  if (segments[0] === "home" && segments.length === 2) {
    return {
      parent: "home",
      parentTitle: "Home",
      childLabel: "Chat",
    };
  }

  // /ads/campaign → Campaigns:All
  if (pathname === "/ads/campaign") {
    return {
      parent: "campaigns",
      parentTitle: "Campaigns",
      childLabel: "All",
      parentHref: "/ads/campaign",
    };
  }

  // /ads/campaign/[id] → Campaign:Chat
  if (segments[0] === "ads" && segments[1] === "campaign" && segments.length === 3) {
    return {
      parent: "campaigns",
      parentTitle: "Campaign",
      childLabel: "Chat",
      parentHref: "/ads/campaign",
    };
  }

  if (segments.length < 2) return null;

  const [parent] = segments;
  const section = NAV_SECTIONS[parent];
  if (!section) return null;

  // Find the matching item to get the proper label
  const item = section.items.find((i) => i.href === pathname);
  if (!item) return null;

  return {
    parent,
    parentTitle: section.title,
    childLabel: item.label,
    items: section.items,
  };
}
