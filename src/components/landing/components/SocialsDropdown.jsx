"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import Link from "next/link";

const socials = [
  {
    name: "Twitter/X",
    href: "https://twitter.com/Blot_dev",
    icon: "/integrations/greyscale/twitter_greyscale.png",
  },
  {
    name: "LinkedIn",
    href: "https://www.linkedin.com/company/blotdev",
    icon: "/integrations/greyscale/linkedin_greyscale.png",
  },
];

export default function SocialsDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-sm text-ink hover:text-graphite transition-colors"
      >
        Our Socials
        <ChevronDownIcon className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute top-full mt-2 left-0 bg-paper border border-sketch/30 rounded-lg shadow-lg py-2 w-48 z-50">
          {socials.map((social) => (
            <Link
              key={social.name}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 px-4 py-2 text-sm text-graphite hover:bg-sketch/10 hover:text-ink transition-colors"
              onClick={() => setIsOpen(false)}
            >
              <Image
                src={social.icon}
                alt={social.name}
                width={16}
                height={16}
                className="opacity-70"
              />
              {social.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
