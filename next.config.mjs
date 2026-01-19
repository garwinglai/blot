/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: "/Users/obishop/Desktop/blot",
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
    ],
  },
};

export default nextConfig;
