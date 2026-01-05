"use client";

import RichText from "../RichText";

export default function Quote({ content }) {
  return (
    <blockquote className="border-l-4 border-silver pl-4 italic my-6 text-slate">
      <RichText richText={content.rich_text} />
    </blockquote>
  );
}
