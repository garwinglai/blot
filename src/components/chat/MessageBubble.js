"use client";

export default function MessageBubble({ message }) {
  const isUser = message.type === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] px-3 py-2 rounded-lg text-sm ${
          isUser
            ? "bg-blue-600 text-white"
            : "bg-gray-100 text-gray-900"
        }`}
      >
        <p className="text-sm">{message.content}</p>
        <p className={`text-xs mt-1 ${
          isUser ? "text-blue-100" : "text-gray-500"
        }`}>
          {isUser ? "Me" : "Lumi"}
        </p>
      </div>
    </div>
  );
}
