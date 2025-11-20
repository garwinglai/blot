import Image from "next/image";

export default function Hero() {
  return (
    <section className="pt-40 pb-8 px-6 relative z-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-baseline gap-3 sm:gap-6">
          <h1 className="text-[clamp(2rem,8vw,4.5rem)] sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight leading-tight">
            <span className="whitespace-nowrap">One prompt,</span><br /><span className="whitespace-nowrap">curated ads everywhere.</span>
          </h1>
        </div>

              {/* Blot Trail logo at the bottom */}
      <div className="mt-8 flex justify-center">
        <Image
          src="/logo/Blot_Trail.png"
          alt="Blot"
          width={1585}
            height={182}
          quality={100}
          className="h-8 w-auto"
        />
      </div>

        <p className="text-base text-neutral-dark font-light leading-relaxed max-w-2xl">
          <br />AI that helps you create clear, on-brand marketing — simply, calmly, and without the noise.
        </p>

        <p className="text-base font-light leading-relaxed max-w-2xl" style={{ color: '#9B86BD' }}>
          <br />Waitlist opening tomorrow, November 20th.  <br />Launching in January 2026.
        </p>
      </div>
    </section>
  );
}
