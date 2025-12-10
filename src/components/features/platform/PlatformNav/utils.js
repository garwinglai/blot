import { NAV_SECTIONS } from "@/data/navigation";

// Extract breadcrumb info from pathname
export function getActiveBreadcrumb(pathname) {
  const segments = pathname.split("/").filter(Boolean);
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
