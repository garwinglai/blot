import Image from "next/image";

const integrations = [
  { src: "/integrations/x.png", alt: "X" },
  { src: "/integrations/meta.png", alt: "Meta" },
  { src: "/integrations/instagram.png", alt: "Instagram" },
  { src: "/integrations/figma.png", alt: "Figma" },
];

export default function IntegrationRibbon() {
  return (
    <section className="py-12 px-6 relative z-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col items-center gap-6">
          <p className="text-sm text-neutral-dark/70 font-light tracking-wide">
            Connected with what you use, with more coming soon.
          </p>
          <div className="flex items-center justify-center gap-12 flex-wrap">
            {integrations.map((integration) => (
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
      </div>
    </section>
  );
}
