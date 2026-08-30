import Image from "next/image";
import { INTEGRATIONS_V2 } from "@/content/landing-v2";

export default function IntegrationsRibbon() {
  return (
    <section className="relative z-20 pt-2 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 mb-8">
          <span className="text-sm text-slate w-full text-center md:w-auto">
            Blot&apos;s friends
          </span>

          {INTEGRATIONS_V2.map((integration) => {
            const size = integration.size ?? 20;
            return (
              <div key={integration.name} className="flex items-center gap-2 opacity-50 dark:opacity-70">
                {/* ⚠️ THE ICONS ARE FLAT #64748b SVGs AND CANNOT BE RECOLOURED
                    BY CSS `fill` — they are loaded as images, not inlined, so
                    the fill is baked in. On the dark ground that slate sits at
                    about 3.2:1 before the wrapper's opacity halves it, which is
                    a row of logos you cannot make out.

                    brightness-0 crushes every pixel to black and invert flips
                    it to white; the wrapper opacity then dials that back to the
                    quiet grey a logo row should be. Doing it in this order is
                    what makes the result colour-independent — it works for any
                    source hue, so a new logo dropped into INTEGRATIONS_V2 needs
                    no per-icon handling.

                    Opacity goes 50 -> 70 on dark: white at 50% on near-black is
                    dimmer than slate at 50% on near-white was. */}
                <Image
                  src={integration.icon}
                  alt={integration.name}
                  width={size}
                  height={size}
                  unoptimized
                  className="dark:brightness-0 dark:invert"
                />
                <span className="text-sm text-slate font-medium hidden md:inline">
                  {integration.name}
                </span>
              </div>
            );
          })}

          <span className="text-sm text-slate">+ more</span>
        </div>
      </div>
    </section>
  );
}
