import { Client } from "@notionhq/client";

let notionClient = null;

/**
 * Get singleton Notion client instance
 * @returns {Client} Notion client
 */
export function getNotionClient() {
  if (!notionClient) {
    const token = process.env.NOTION_TOKEN;

    if (!token) {
      throw new Error("NOTION_TOKEN environment variable is not set");
    }

    notionClient = new Client({
      auth: token,
    });
  }
  return notionClient;
}
