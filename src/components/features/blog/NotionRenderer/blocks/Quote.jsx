"use client";

import RichText from "../RichText";

export default function Quote({ content }) {
  return (
    <blockquote className="border-l-2 border-plum/30 pl-5 my-6 text-ink/70 italic">
      <RichText richText={content.rich_text} />
    </blockquote>
  );
}
