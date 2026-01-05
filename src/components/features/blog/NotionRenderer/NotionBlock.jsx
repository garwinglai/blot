"use client";

import {
  Paragraph,
  Heading1,
  Heading2,
  Heading3,
  ListItem,
  Todo,
  Toggle,
  ImageBlock,
  Video,
  Code,
  Quote,
  Callout,
  NotionDivider,
  Bookmark,
  Embed,
  Table,
} from "./blocks";

/**
 * Render a single Notion block by delegating to specialized components
 */
export default function NotionBlock({ block }) {
  const { type } = block;
  const content = block[type];

  switch (type) {
    case "paragraph":
      return <Paragraph content={content} />;

    case "heading_1":
      return <Heading1 content={content} />;

    case "heading_2":
      return <Heading2 content={content} />;

    case "heading_3":
      return <Heading3 content={content} />;

    case "bulleted_list_item":
    case "numbered_list_item":
      return <ListItem content={content} />;

    case "to_do":
      return <Todo content={content} />;

    case "toggle":
      return <Toggle content={content} />;

    case "image":
      return <ImageBlock content={content} />;

    case "video":
      return <Video content={content} />;

    case "code":
      return <Code content={content} />;

    case "quote":
      return <Quote content={content} />;

    case "callout":
      return <Callout content={content} />;

    case "divider":
      return <NotionDivider />;

    case "bookmark":
      return <Bookmark content={content} />;

    case "embed":
      return <Embed content={content} />;

    case "table":
      return <Table />;

    case "column_list":
    case "column":
      // Columns require recursive rendering - not supported
      return null;

    default:
      // Log unsupported blocks in development
      if (process.env.NODE_ENV === "development") {
        console.log("Unsupported block type:", type);
      }
      return null;
  }
}
