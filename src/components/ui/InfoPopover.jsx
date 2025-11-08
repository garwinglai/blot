"use client";

import { useState } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";

export default function InfoPopover({ items }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        className="inline-flex items-center justify-center text-neutral-dark/60 hover:text-primary transition-colors duration-200 cursor-pointer p-0"
        aria-label="More information"
      >
        <InformationCircleIcon className="w-5 h-5" />
      </button>

      {isOpen && (
        <div
          className="absolute left-0 top-full mt-2 w-80 bg-white rounded-xl shadow-lg border border-neutral-dark/10 p-4 z-50"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <ul className="text-sm text-neutral-dark font-light space-y-2">
            {items.map((item, index) => (
              <li key={index}>
                • <span className="text-bg-dark">{item.label}:</span> {item.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
