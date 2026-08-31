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
  // ⚠️ NEVER BUNDLE A PACKAGE WHOSE VALUE IS A PATH TO ITSELF.
  //
  // ffmpeg-static exports the absolute path of a binary sitting next to its own JS,
  // computed from __dirname. Webpack bundled it into .next/server/vendor-chunks/, so that
  // path resolved to a file that does not exist and every burn failed with
  // "spawn .../.next/server/vendor-chunks/ffmpeg ENOENT". It passed every unit test, because
  // vitest does not bundle — so the symptom only appeared in the running app, as ad clips
  // silently shipping with no text on them (the overlay degrades rather than failing).
  serverExternalPackages: ["ffmpeg-static"],
  // Force-include files the tracer can't discover by following JS requires.
  //
  // sharp: the platform binding (@img/sharp-<platform>) is require()d, so the tracer
  // finds it, but that .node then dlopen's libvips-cpp.so out of a SEPARATE package
  // (@img/sharp-libvips-<platform>) through the dynamic linker. Nothing in JS ever
  // references it, so tracing dropped the .so and every route that imports sharp —
  // 20 of them, including /api/chat/stream — 500'd at module load on Vercel with
  // "ERR_DLOPEN_FAILED: libvips-cpp.so.8.18.3". Globs that match nothing (the linux
  // binaries on a mac build) are a no-op, so listing every platform is safe.
  //
  // public/fonts: the ad renderer reads these woff2 files off disk and inlines
  // them as base64 so a rendered ad never depends on a font CDN. Nothing in JS
  // imports them, so the tracer can't find them and they'd be absent in prod —
  // where the failure is silent (ads render in the wrong typeface, not an error).
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/next/dist/compiled/source-map/**",
      "./node_modules/@img/sharp-libvips-*/**",
      "./node_modules/@img/sharp-linux-*/**",
      "./node_modules/@img/sharp-darwin-*/**",
      "./public/fonts/**",
      // The ffmpeg binary is fetched by ffmpeg-static's postinstall and referenced only as a
      // runtime path string, so nothing in JS points at it for the tracer to follow. Without
      // this it is absent in production and text overlay is silently off — the same failure
      // mode as the fonts above.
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
 * ⚠️ withBotId ADDS PROXY REWRITES, AND THEY ARE THE POINT. BotID's challenge
 * script is served from our own origin under an opaque path rather than from
 * Vercel's domain, so an ad-blocker or a privacy extension cannot quietly strip
 * it — which would leave `checkBotId()` seeing no headers and failing every
 * real visitor. Do not replace this with a bare `export default nextConfig`.
 */
export default withBotId(nextConfig);
