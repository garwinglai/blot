"use client";

import Image from "next/image";
import OrbitingItems3D from "../../landing/PoweredBy/OrbitingItems3D";
import { POWERED_BY } from "@/content/landing-v2";

export default function PoweredByV2() {
  const orbitingLogos = POWERED_BY.map((item) => (
    <Image
      key={item.name}
      src={item.logo}
      alt={item.name}
      width={32}
      height={32}
      className="object-contain rounded"
    />
  ));

  const centerElement = (
    <div className="animate-float z-10">
      <div className="relative">
        <Image
          src="/blottie/tilting.png"
          alt="Blottie"
          width={200}
          height={200}
          className="object-contain"
        />
        <div
          className="absolute inset-0 -z-10 blur-xl opacity-30"
          style={{
            background: "radial-gradient(circle, var(--color-grape) 0%, transparent 70%)",
          }}
        />
      </div>
    </div>
  );

  return (
    <section className="py-8 px-6">
      <div className="max-w-4xl mx-auto text-center">
        <h2 className="text-xs text-slate uppercase tracking-[0.2em] mb-2">
          Powered by
        </h2>
        <p className="text-slate text-sm mb-8">
          The best AI working together for you
        </p>

        <OrbitingItems3D
          radiusX={220}
          radiusY={70}
          tiltAngle={330}
          duration={25}
          items={orbitingLogos}
          centerElement={centerElement}
        />
      </div>
    </section>
  );
}
