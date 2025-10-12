import ResizableBackdashLeftNavMenu from "@/components/nav/ResizableBackdashLeftNavMenu";
import ResizableChatInterface from "@/components/chat/ResizableChatInterface";

export default function BackDashLayout({ children }) {
  return (
    <div className="flex h-full bg-gray-50">
      {/* Resizable Left Navigation Menu for Settings */}
      <ResizableBackdashLeftNavMenu />

      {/* Main Settings Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>

      {/* Resizable Chat Interface */}
      <ResizableChatInterface />
    </div>
  );
}

