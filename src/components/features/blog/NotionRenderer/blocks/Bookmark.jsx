"use client";

export default function Bookmark({ content }) {
  return (
    <a
      href={content.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block p-4 border border-silver rounded-lg hover:bg-silver/20 my-4 text-plum hover:underline"
    >
      {content.url}
    </a>
  );
}
