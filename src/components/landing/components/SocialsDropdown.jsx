"use client";

import Dropdown from "./Dropdown";
import { SOCIALS } from "../data";

const items = SOCIALS.map((social) => ({
  label: social.name,
  href: social.href,
  external: true,
}));

export default function SocialsDropdown() {
  return <Dropdown title="Our Socials" items={items} />;
}
