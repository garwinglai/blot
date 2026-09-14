"use client";

import { Dropdown } from "@/components/ui";
import { TOOL_CATALOG } from "@/lib/tools/intake";

/**
 * The free tools, in the nav.
 *
 * Items come from TOOL_CATALOG, the same list the index page, emails and reports
 * use, so adding a tool is one edit.
 *
 * The label keeps both qualifiers. "Free" is why a stranger clicks, and "AI" says
 * these are not a CPM calculator.
 */
const items = TOOL_CATALOG.map((tool) => ({ label: tool.name, href: `/tools/${tool.slug}` }));

export default function FreeToolsDropdown() {
  return <Dropdown title="Free AI tools" items={items} />;
}
