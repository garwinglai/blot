"use client";

export default function Code({ content }) {
  return (
    <pre className="bg-coal text-cream p-4 rounded-lg overflow-x-auto my-6">
      <code className="text-sm">
        {content.rich_text.map((t) => t.plain_text).join("")}
      </code>
    </pre>
  );
}
