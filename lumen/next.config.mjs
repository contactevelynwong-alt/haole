

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  serverExternalPackages: ["better-sqlite3", "@anthropic-ai/claude-agent-sdk", "mammoth", "pdfjs-dist"],
  devIndicators: false,
  webpack(config) {
    config.resolve.alias = { ...config.resolve.alias, sharp: false, "onnxruntime-node": false };
    return config;
  },
};
export default nextConfig;
