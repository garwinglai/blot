"use client";

import Link from "next/link";

function GlowUnderline() {
  return (
    <div className="absolute -bottom-1.5 left-0 right-0 h-0.5 nav-glow-bar" />
  );
}

export default function NavLink({ href, children, isActive, onClick }) {
  return (
    <Link
      href={href}
      onClick={onClick ? (e) => { e.preventDefault(); onClick(); } : undefined}
      className="relative text-sm text-ink hover:text-slate transition-colors"
    >
      {isActive ? (
        <span className="nav-glow-text">{children}</span>
      ) : (
        children
      )}
      {isActive && <GlowUnderline />}
    </Link>
  );
}

export { GlowUnderline };
