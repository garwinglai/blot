"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useRail } from "./RailContext";

/**
 * The mark at the top of the rail. Clicking it closes any open panel and starts a
 * fresh chat, same as the old top-bar logo did.
 *
 * ⚠️ IT SITS IN THE SAME COLUMN AS EVERY ICON BELOW IT, AND IT DID NOT. The rows
 * live inside a `px-1.5` group and carry `px-[9px]` of their own, so their glyphs
 * start at 15px; this row was outside that group with only its own `px-[9px]`, so
 * the mark started at 9 and hung six pixels left of the whole rail. The wrapper
 * below is that missing group. The 18px box plus `object-contain` is the other
 * half: `h-[18px] w-auto` let a mark wider than it is tall spill out of the column
 * and re-break the alignment from the other side.
 *
 * ⚠️ THE "IN BETA" PILL IS GONE. It was a permanent apology in the one spot the
 * eye lands first, and it told an owner evaluating us that this is a toy. The
 * BetaBadge component went with it.
 */
export default function RailLogo() {
  const { closePanel, triggerNewChat } = useWorkspace();
  const { expanded } = useRail();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleLogoClick = (e) => {
    e.preventDefault();
    closePanel();
    triggerNewChat();
    startTransition(() => router.push("/home"));
  };

  return (
    <div className="shrink-0 px-1.5 pt-2 pb-1">
      <Link
        href="/home"
        onClick={handleLogoClick}
        aria-label="Blot home"
        className={`flex items-center gap-2.5 rounded-md px-[9px] py-1.5 transition-opacity hover:opacity-80 ${
          isPending ? "opacity-60" : ""
        }`}
      >
        {/* Both marks render; the `.dark` class (set pre-paint in the layout's
            theme script) shows the right one via CSS. See `.logo-light` /
            `.logo-dark` in globals.css. */}
        <span className="grid h-[18px] w-[18px] shrink-0 place-items-center">
          <Image
            src="/logo/primary.svg"
            alt="Blot"
            width={18}
            height={18}
            className="logo-light col-start-1 row-start-1 h-[18px] w-[18px] object-contain"
            unoptimized
            priority
          />
          <Image
            src="/logo/primary_white.svg"
            alt=""
            width={18}
            height={18}
            className="logo-dark col-start-1 row-start-1 h-[18px] w-[18px] object-contain"
            unoptimized
            priority
          />
        </span>
        <span
          aria-hidden={!expanded}
          className={`min-w-0 flex-1 truncate text-[13px] font-semibold text-ink transition-opacity duration-150 ${
            expanded ? "opacity-100" : "opacity-0"
          }`}
        >
          Blot
        </span>
      </Link>
    </div>
  );
}
