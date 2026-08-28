/**
 * The manifest is linked HERE and nowhere else on purpose.
 *
 * It makes /admin installable as its own home-screen app ("Blot Admin",
 * start_url /admin/users) without touching what customers see. Put it in the
 * root layout instead and every visitor to the landing page would be prompted
 * to install an admin console.
 */
export const metadata = {
  title: "Admin | Blot",
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "Blot Admin", statusBarStyle: "default" },
};

// Paints the Android status bar to match the app rather than leaving it white.
// Next 15 rejects themeColor inside `metadata` — it belongs on `viewport`.
export const viewport = { themeColor: "#faf8f5" };

export default function AdminRootLayout({ children }) {
  return (
    <div className="bg-paper h-screen relative flex flex-col">
      <div className="relative z-10 flex-1 flex flex-col">{children}</div>
    </div>
  );
}
