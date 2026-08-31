"use client";

import { Dropdown } from "@/components/ui";
import { TOOL_CATALOG } from "@/lib/tools/intake";

/**
 * The free tools, in the nav.
 *
 * ⚠️ ITEMS COME FROM TOOL_CATALOG RATHER THAN BEING TYPED HERE. The same three
 * names appear in this menu, on the index page, in both emails and on every
 * report; a fourth tool should mean one edit, not six, and five of those six are
 * the ones that get forgotten.
 *
 * ⚠️ "Free AI tools", NOT "Tools". Both qualifiers earn their place: "free" is
 * the reason a stranger clicks at all, and "AI" is what says these are not a CPM
 * calculator. Trimming either to keep the bar tidy throws away the offer.
 */
const items = TOOL_CATALOG.map((tool) => ({ label: tool.name, href: `/tools/${tool.slug}` }));

export default function FreeToolsDropdown() {
  return <Dropdown title="Free AI tools" items={items} />;
}
