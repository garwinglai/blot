import { withBotId } from "botid/next/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  compress: false, // Vercel CDN handles compression; Node.js gzip destroys SSE streaming granularity
  productionBrowserSourceMaps: false,
  // Dev-only Next.js indicator. Defaults to bottom-left, where it sits on top of
  // our own dock (notifications + feedback), so park it in the top right.
  devIndicators: {
    position: "top-right",
  },
  // Chromium ships its own binary and must not be bundled (creative v2 renders designed ads in it).
  // firecrawl-js does an optional `import("undici")` (for a crawl watcher we never use, inside a
  // try/catch). Bundled, webpack tries to resolve it and floods the dev log with "Can't resolve
  // 'undici'" on every route that reaches Firecrawl. Loaded by Node instead, the import just fails quietly.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core", "@mendable/firecrawl-js"],
  // Force-include files the tracer can't discover by following JS requires.
  //
  // sharp: the platform binding dlopens libvips-cpp.so from a separate package
  // (@img/sharp-libvips-<platform>) that nothing in JS references. Without these globs
  // every route importing sharp, including /api/chat/stream, fails at module load on Vercel.
  // Globs that match nothing on the build platform are a no-op.
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/next/dist/compiled/source-map/**",
      "./node_modules/@img/sharp-libvips-*/**",
      "./node_modules/@img/sharp-linux-*/**",
      "./node_modules/@img/sharp-darwin-*/**",
    ],
    // @sparticuz/chromium reads its compressed browser from bin/ by a path built at runtime,
    // so the tracer never sees it. Without this every designed ad fails on Vercel with
    // "The input directory .../@sparticuz/chromium/bin does not exist". API routes only (67MB).
    // ./fonts/ lands at /var/task/fonts, a folder the Lambda Chromium's fontconfig reads. Its only
    // font is Open Sans, which has no ★, ✓ or →, so those drew as blank space on every ad (production
    // 2026-10-10: a five-star row came out empty). DejaVu Sans is the fallback for any such symbol.
    "/api/**": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/**"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "jiklkgvobzaaeinivwhm.supabase.co",
        pathname: "/storage/v1/object/**",
      },
      {
        protocol: "https",
        hostname: "fal.media",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "picsum.photos",
        pathname: "/**",
      },
    ],
  },
};

/**
 * ⚠️ withBotId adds proxy rewrites that serve BotID's challenge script from our
 * own origin, so ad-blockers cannot strip it. Without them `checkBotId()` sees
 * no headers and fails every real visitor.
 */
export default withBotId(nextConfig);
