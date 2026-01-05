"use client";

import RichText from "../RichText";

export default function ListItem({ content }) {
  return (
    <li className="my-1">
      <RichText richText={content.rich_text} />
    </li>
  );
}
