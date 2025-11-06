import ResizableLeftNavMenu from "@/components/nav/ResizableLeftNavMenu";
import { requireAuth } from "@/lib/auth";

export default async function BackDashLayout({ children }) {
  // Protect this layout - redirect to sign-in if not authenticated
  await requireAuth();

  return (
    <div className="flex h-full bg-bg-light">
      {/* Resizable Left Navigation Menu */}
      <ResizableLeftNavMenu />

      {/* Vertical Divider */}
      <div className="w-px bg-neutral-dark/5" />

      {/* Main Settings Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

