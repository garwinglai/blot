"use client";

export default function Embed({ content }) {
  return (
    <iframe
      src={content.url}
      className="w-full h-96 rounded-lg my-6 border-0"
      title="Embedded content"
    />
  );
}
