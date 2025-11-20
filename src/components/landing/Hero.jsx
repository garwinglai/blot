import Image from "next/image";

export default function Hero() {
  return (
    <section className="pt-40 pb-24 px-6 relative z-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-baseline gap-3 sm:gap-6">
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
            className="flex-shrink-0 h-10 sm:h-16 md:h-20 lg:h-24 w-auto max-w-[25%] sm:max-w-none object-contain"
          />
        </div>
        <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight mb-4 leading-tight -mt-3">
          curated ads everywhere.
        </h1>

        <p className="text-base text-neutral-dark font-light leading-relaxed max-w-2xl">
          AI that helps you create clear, on-brand marketing — simply, calmly, and without the noise.
        </p>

        <p className="text-base font-light leading-relaxed max-w-2xl" style={{ color: '#9B86BD' }}>
          Waitlist opening soon.  Launching in January 2026.
        </p>
      </div>
    </section>
  );
}
