import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@tern-secure/realtime", "@tern-secure/chat"],
};

export default nextConfig;
