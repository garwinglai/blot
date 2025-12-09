"use client";

import { Dropdown } from "@/components/ui";
import { SOCIALS } from "@/content";

const items = SOCIALS.map((social) => ({
  label: social.name,
  href: social.href,
  external: true,
}));

export default function SocialsDropdown() {
  return <Dropdown title="Our Socials" items={items} />;
}
