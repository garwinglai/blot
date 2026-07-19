import { removeBackground } from "@/services/fal";

const ALLOWED_EXTENSIONS = /\.(jpg|jpeg|png|webp)$/i;
const TIMEOUT_MS = 15_000;

/**
 * Process product images: deduplicate, remove backgrounds, cache results.
 * @param {Object} params
 * @param {Array<{id: string, url: string, name: string, backgroundRemoved?: boolean, transparentUrl?: string}>} params.images
 * @param {Object} params.supabase - Supabase client
 * @returns {Promise<Map<string, string>>} Map of image id to processed URL
 */
export async function prepareImages({ images, supabase, meter }) {
  const seen = new Set();
  const unique = images.filter((img) => {
    if (seen.has(img.id)) return false;
    seen.add(img.id);
    return true;
  });

  const resultMap = new Map();

  const alreadyProcessed = unique.filter((img) => img.backgroundRemoved);
  for (const img of alreadyProcessed) {
    resultMap.set(img.id, img.transparentUrl || img.url);
  }

  const toProcess = unique.filter(
    (img) => !img.backgroundRemoved && ALLOWED_EXTENSIONS.test(img.url)
  );

  const skipped = unique.filter(
    (img) => !img.backgroundRemoved && !ALLOWED_EXTENSIONS.test(img.url)
  );
  for (const img of skipped) {
    resultMap.set(img.id, img.url);
  }

  const processed = await withConcurrency(
    toProcess,
    (img) => processOne(img, supabase, meter),
    3
  );

  for (const { id, url } of processed) {
    resultMap.set(id, url);
  }

  return resultMap;
}

async function processOne(image, supabase, meter) {
  try {
    const processedUrl = await withTimeout(
      removeBackground(image.url, { meter }),
      TIMEOUT_MS
    );

    if (processedUrl) {
      await supabase
        .from("assets")
        .update({ background_removed: true, transparent_url: processedUrl })
        .eq("id", image.id);

      return { id: image.id, url: processedUrl };
    }
  } catch (error) {
    console.warn(`[prepareImages] Failed for ${image.id}:`, error.message);
  }

  return { id: image.id, url: image.url };
}

async function withTimeout(promise, ms) {
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms)
  );
  return Promise.race([promise, timeout]);
}

async function withConcurrency(items, fn, limit = 3) {
  const results = [];
  for (let i = 0; i < items.length; i += limit) {
    const batch = items.slice(i, i + limit);
    const batchResults = await Promise.all(batch.map(fn));
    results.push(...batchResults);
  }
  return results;
}
