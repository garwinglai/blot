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
  // Force-include Next.js compiled source-map (missing in Vercel serverless bundle)
  outputFileTracingIncludes: {
    "/**": ["./node_modules/next/dist/compiled/source-map/**"],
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

export default nextConfig;
