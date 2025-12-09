"use client";

import { Dropdown } from "@/components/ui";
import { CONFIG } from "@/content";

const items = [{ label: "Email", href: `mailto:${CONFIG.email}` }];

export default function ContactDropdown() {
  return <Dropdown title="Contact Us" items={items} />;
}
