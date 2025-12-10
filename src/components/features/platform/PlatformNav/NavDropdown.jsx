"use client";

import { Dropdown } from "@/components/ui";
import { GlowUnderline } from "./NavLink";

export default function NavDropdown({ title, items, isActive }) {
  return (
    <div className="relative">
      <Dropdown title={title} items={items} isActive={isActive} />
      {isActive && <GlowUnderline />}
    </div>
  );
}
