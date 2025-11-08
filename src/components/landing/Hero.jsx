import Link from "next/link";
import Image from "next/image";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

export default function Hero() {
  return (
    <section className="pt-40 pb-24 px-6 relative z-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-baseline gap-6">
          <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight leading-tight">
            One prompt,
          </h1>
          <Image
            src="/icons/chat_dots_purple_icon.png"
            alt=""
            width={777}
            height={245}
            quality={100}
            priority
            className="flex-shrink-0 h-16 sm:h-20 md:h-24 w-auto"
          />
        </div>
        <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight mb-4 leading-tight -mt-3">
          curated ads everywhere.
        </h1>

        <p className="text-base text-neutral-dark font-light leading-relaxed mb-6 max-w-2xl">
          AI that helps you create clear, on-brand ads — simply, calmly, and without the noise.
        </p>

        <Link
          href="/sign-up"
          className="inline-flex items-center gap-2 px-6 py-3 bg-bg-dark text-bg-light rounded-xl text-sm font-medium hover:bg-bg-dark/90 transition-all duration-300 group"
        >
          Start creating
          <ArrowRightIcon className="w-4 h-4 text-bg-light group-hover:translate-x-1 transition-transform duration-300" />
        </Link>
      </div>
    </section>
  );
}
