export const metadata = { title: "Admin | Blot" };

function PaperTexture() {
  return (
    <div
      className="fixed inset-0 pointer-events-none opacity-[0.15] z-40"
      style={{
        backgroundImage: "url(/textures/grain.svg)",
        backgroundRepeat: "repeat",
        backgroundSize: "200px 200px",
        mixBlendMode: "overlay",
      }}
    />
  );
}

export default function AdminRootLayout({ children }) {
  return (
    <div className="bg-paper h-screen relative flex flex-col">
      <PaperTexture />
      <div className="relative z-10 flex-1 flex flex-col">{children}</div>
    </div>
  );
}
