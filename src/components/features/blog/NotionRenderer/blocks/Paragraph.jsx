"use client";

import RichText from "../RichText";

export default function Paragraph({ content }) {
  if (!content.rich_text?.length) {
    return <div className="h-4" />; // Empty paragraph as spacing
  }

  return (
    <p className="my-4 leading-relaxed">
      <RichText richText={content.rich_text} />
    </p>
  );
}
