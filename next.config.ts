import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.PORTFOLIO_NEXT_DIST_DIR ?? (process.env.NODE_ENV === "production" ? ".next-production" : ".next"),
  serverExternalPackages: [],
};

export default nextConfig;
