import LeftNavMenu from "@/components/nav/LeftNavMenu";
import ChatInterface from "@/components/chat/ChatInterface";

export default function AppLayout({ children }) {
  return (
    <div className="flex h-full bg-gray-50">
      {/* Left Navigation Menu */}
      <div className="w-64 bg-white border-r border-gray-200 flex-shrink-0">
        <LeftNavMenu />
      </div>

      {/* Main Dashboard Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>

      {/* Chat Interface - 1/4 of screen width */}
      <div className="w-1/4 bg-white border-l border-gray-200 flex-shrink-0">
        <ChatInterface />
      </div>
    </div>
  );
}
