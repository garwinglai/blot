import ResizableLeftNavMenu from "@/components/nav/ResizableLeftNavMenu";
import ResizableChatInterface from "@/components/chat/ResizableChatInterface";

export default function FrontDashLayout({ children }) {
  return (
    <div className="flex h-full bg-gray-50">
      {/* Resizable Left Navigation Menu */}
      <ResizableLeftNavMenu />

      {/* Main Dashboard Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>

      {/* Resizable Chat Interface */}
      <ResizableChatInterface />
    </div>
  );
}

