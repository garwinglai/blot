import Image from "next/image";

export default function LandingFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="py-8 px-6 relative z-10">
      <div className="max-w-4xl mx-auto text-center">
        <Image
          src="/logo/lumi_primary_logo_and_wordmark.png"
          alt="Lumi"
          width={50}
          height={50}
          className="mx-auto mb-4"
        />
        <div className="text-xs text-neutral-dark/60 font-light">
          © {currentYear} Lumi Labs
        </div>
      </div>
    </footer>
  );
}
