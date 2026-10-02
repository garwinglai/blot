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
  // ⚠️ Keep ffmpeg-static external. It exports a binary path computed from
  // __dirname, and bundling it points that path at a file that does not exist.
  // Vitest does not bundle, so only the running app breaks: ad clips ship with no text overlay.
  // Chromium ships its own binary and must not be bundled (creative v2 renders designed ads in it).
  // firecrawl-js does an optional `import("undici")` (for a crawl watcher we never use, inside a
  // try/catch). Bundled, webpack tries to resolve it and floods the dev log with "Can't resolve
  // 'undici'" on every route that reaches Firecrawl. Loaded by Node instead, the import just fails quietly.
  serverExternalPackages: ["ffmpeg-static", "@sparticuz/chromium", "puppeteer-core", "@mendable/firecrawl-js"],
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
      // The ffmpeg binary is fetched by ffmpeg-static's postinstall and referenced only as a
      // runtime path string, so nothing in JS points at it for the tracer to follow. Without
      // this it is absent in production and text overlay is silently off.
      "./node_modules/ffmpeg-static/**",
    ],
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
