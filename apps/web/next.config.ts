import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  transpilePackages: ["@relay/cursor-runner", "@relay/asset-gen", "@relay/harness"],
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
};

export default nextConfig;
