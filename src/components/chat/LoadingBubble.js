"use client";

export default function LoadingBubble() {
  return (
    <div className="flex justify-start">
      <div className="bg-gray-100 text-gray-900 px-3 py-2 rounded-lg max-w-[85%]">
        <div className="flex items-center space-x-2">
          <div className="flex space-x-1">
            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
            <div 
              className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" 
              style={{ animationDelay: "0.1s" }}
            ></div>
            <div 
              className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" 
              style={{ animationDelay: "0.2s" }}
            ></div>
          </div>
          <span className="text-xs text-gray-500">Lumi is thinking...</span>
        </div>
      </div>
    </div>
  );
}
