import Image from "next/image";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="py-8 px-6 bg-paper border-t border-silver/30">
      <div className="max-w-7xl mx-auto flex flex-col items-center gap-3">
        <Image
          src="/logo/Blottie_Primary.png"
          alt="Blot"
          width={40}
          height={40}
          className="opacity-80"
        />

        <p className="text-sm text-slate">Developed by Blot Studios.</p>

        <p className="text-xs text-slate/60 mt-1">© {currentYear} Blot Studios</p>
      </div>
    </footer>
  );
}
