import Image from "next/image";
import Link from "next/link";

export default function Footer() {
  const currentYear = new Date().getFullYear();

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

  return (
    <footer className="py-8 px-6 bg-paper border-t border-sketch/30">
      <div className="max-w-7xl mx-auto flex flex-col items-center gap-3">
        <Image
          src="/logo/Blottie_Primary.png"
          alt="Blot"
          width={40}
          height={40}
          className="opacity-80"
        />

        <p className="text-sm text-graphite">Developed by Blot Studios.</p>

        <div className="flex items-center gap-6 mt-2">
          {socials.map((social) => (
            <Link
              key={social.name}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              className="opacity-50 hover:opacity-100 transition-opacity"
              aria-label={social.name}
            >
              <Image
                src={social.icon}
                alt={social.name}
                width={20}
                height={20}
              />
            </Link>
          ))}
        </div>

        <p className="text-xs text-graphite/60 mt-1">
          © {currentYear} Blot Studios
        </p>
      </div>
    </footer>
  );
}
