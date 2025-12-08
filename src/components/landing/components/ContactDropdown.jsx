"use client";

import Dropdown from "./Dropdown";
import { CONFIG } from "../data";

const items = [{ label: "Email", href: `mailto:${CONFIG.email}` }];

export default function ContactDropdown() {
  return <Dropdown title="Contact Us" items={items} />;
}
