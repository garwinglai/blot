import Image from "next/image";

const primaryIntegrations = [
  { src: "/integrations/x.png", alt: "X" },
  { src: "/integrations/meta.png", alt: "Meta" },
  { src: "/integrations/instagram.png", alt: "Instagram" },
  { src: "/integrations/figma.png", alt: "Figma" },
];

const otherIntegrations = [
  { src: "/integrations/tiktok.png", alt: "TikTok" },
  { src: "/integrations/canva.png", alt: "Canva" },
  { src: "/integrations/linkedin.png", alt: "LinkedIn" },
  { src: "/integrations/youtube.png", alt: "YouTube" },
];

export default function IntegrationRibbon() {
  return (
    <section className="py-6 px-6 relative z-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col items-center gap-6">
          <p className="text-sm text-neutral-dark/70 font-light tracking-wide">
            Connected with
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-8 sm:gap-12">
            {/* Primary integrations */}
            <div className="flex items-center justify-center gap-8 flex-wrap">
              {primaryIntegrations.map((integration) => (
                <Image
                  key={integration.alt}
                  src={integration.src}
                  alt={integration.alt}
                  width={48}
                  height={48}
                  className="opacity-100 hover:opacity-70 transition-opacity duration-300"
                />
              ))}
            </div>

            {/* Vertical separator - hidden on mobile */}
            <div className="hidden sm:block h-12 w-px bg-neutral-dark/20"></div>

            {/* Other integrations */}
            <div className="flex items-center justify-center gap-8 flex-wrap">
              {otherIntegrations.map((integration) => (
                <Image
                  key={integration.alt}
                  src={integration.src}
                  alt={integration.alt}
                  width={48}
                  height={48}
                  className="opacity-40 hover:opacity-70 transition-opacity duration-300 grayscale"
                />
              ))}
            </div>
          </div>

          {/* Footer text */}
          <div className="mt-20 text-center">
            <p className="text-sm text-neutral-dark/70 font-light">
              Developed by Blot Studios.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
