"use client";

import RichText from "../RichText";

export function Heading1({ content }) {
  return (
    <h1 className="text-3xl font-bold mt-8 mb-4">
      <RichText richText={content.rich_text} />
    </h1>
  );
}

export function Heading2({ content }) {
  return (
    <h2 className="text-2xl font-bold mt-6 mb-3">
      <RichText richText={content.rich_text} />
    </h2>
  );
}

export function Heading3({ content }) {
  return (
    <h3 className="text-xl font-semibold mt-5 mb-2">
      <RichText richText={content.rich_text} />
    </h3>
  );
}
