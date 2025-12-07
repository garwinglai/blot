"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import Button from "@/components/ui/Button";

export default function TopNav({ onOpenWaitlist }) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 transition-all duration-200 border-b"
      style={{
        backgroundColor: isScrolled ? 'rgba(250, 248, 245, 1)' : 'transparent',
        borderBottomColor: isScrolled ? 'rgba(80, 84, 89, 0.2)' : 'transparent'
      }}
    >
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
        <Link href="/" className="hover:opacity-90 transition-opacity">
          <Image
            src="/logo/Blottie_Wordmark_Primary.png"
            alt="Blot"
            width={130}
            height={40}
            priority
            className="h-10 w-auto"
          />
        </Link>

        <Button
          variant="secondary"
          size="sm"
          onClick={onOpenWaitlist}
        >
          Join Waitlist
        </Button>
      </div>
    </nav>
  );
}
