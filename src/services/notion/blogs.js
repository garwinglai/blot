import { getNotionClient } from "./client";

const DATABASE_ID = process.env.NOTION_BLOG_DATABASE_ID;

/**
 * Get the data source ID for a database (required for v5+ SDK)
 * @param {string} databaseId - The database ID
 * @returns {Promise<string>} The data source ID
 */
async function getDataSourceId(databaseId) {
  const notion = getNotionClient();
  const database = await notion.databases.retrieve({ database_id: databaseId });
  return database.data_sources[0].id;
}

/**
 * Get all published blogs for the list page
 * @returns {Promise<Array>} Array of blog objects
 */
export async function getPublishedBlogs() {
  const notion = getNotionClient();
  const dataSourceId = await getDataSourceId(DATABASE_ID);

  const response = await notion.dataSources.query({
    data_source_id: dataSourceId,
    filter: {
      property: "Published",
      checkbox: { equals: true },
    },
    sorts: [{ property: "Published Date", direction: "descending" }],
  });

  return response.results.map((page) => ({
    id: page.id,
    slug: page.properties.Slug?.rich_text[0]?.plain_text || "",
    title: page.properties.Title?.title[0]?.plain_text || "",
    description: page.properties.Description?.rich_text[0]?.plain_text || "",
    publishedDate: page.properties["Published Date"]?.date?.start || null,
    updatedDate: page.properties["Updated Date"]?.date?.start || null,
    coverImage: page.properties["Cover Image"]?.files[0]?.file?.url || page.properties["Cover Image"]?.files[0]?.external?.url || null,
    tags: page.properties.Tag?.multi_select?.map((t) => t.name) || [],
    readTime: page.properties["Read Time"]?.number || null,
    writtenBy: page.properties["Written By"]?.people[0]?.name || null,
    writtenByAvatar: page.properties["Written By"]?.people[0]?.avatar_url || null,
    position: page.properties["Position"]?.rich_text[0]?.plain_text || null,
  }));
}

/**
 * Get a single blog by slug for the detail page
 * @param {string} slug - The blog slug
 * @returns {Promise<Object|null>} Blog object or null if not found
 */
export async function getBlogBySlug(slug) {
  const notion = getNotionClient();
  const dataSourceId = await getDataSourceId(DATABASE_ID);

  const response = await notion.dataSources.query({
    data_source_id: dataSourceId,
    filter: {
      property: "Slug",
      rich_text: { equals: slug },
    },
  });

  if (!response.results.length) return null;

  const page = response.results[0];
  const blocks = await getPageBlocks(page.id);

  return {
    id: page.id,
    slug,
    title: page.properties.Title?.title[0]?.plain_text || "",
    description: page.properties.Description?.rich_text[0]?.plain_text || "",
    publishedDate: page.properties["Published Date"]?.date?.start || null,
    updatedDate: page.properties["Updated Date"]?.date?.start || null,
    coverImage: page.properties["Cover Image"]?.files[0]?.file?.url || page.properties["Cover Image"]?.files[0]?.external?.url || null,
    tags: page.properties.Tag?.multi_select?.map((t) => t.name) || [],
    readTime: page.properties["Read Time"]?.number || null,
    writtenBy: page.properties["Written By"]?.people[0]?.name || null,
    writtenByAvatar: page.properties["Written By"]?.people[0]?.avatar_url || null,
    position: page.properties["Position"]?.rich_text[0]?.plain_text || null,
    content: blocks,
  };
}

/**
 * Recursively fetch all blocks for a page (handles pagination)
 * @param {string} pageId - The Notion page ID
 * @returns {Promise<Array>} Array of block objects
 */
async function getPageBlocks(pageId) {
  const notion = getNotionClient();
  const blocks = [];
  let cursor = undefined;

  do {
    const response = await notion.blocks.children.list({
      block_id: pageId,
      start_cursor: cursor,
      page_size: 100,
    });

    blocks.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);

  return blocks;
}
