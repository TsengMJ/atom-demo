import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  transpilePackages: ["@relay/cursor-runner", "@relay/asset-gen", "@relay/harness"],
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // Next 15.1: hide bottom-left static/build lightning indicator (boolean `false` only works ≥15.2)
  devIndicators: {
    appIsrStatus: false,
    buildActivity: false,
  },
};

export default nextConfig;
