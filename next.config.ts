import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  turbopack: { root: path.join(__dirname) },
  // The marketing site (public/index.html) is the front door; /app is the ERP.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }], afterFiles: [], fallback: [] };
  },
  async redirects() {
    return [
      { source: "/dashboard", destination: "/app", permanent: false },
      { source: "/sign-in", destination: "/login", permanent: false },
      { source: "/sign-up", destination: "/signup", permanent: false },
    ];
  },
  serverExternalPackages: ["pg"],
  outputFileTracingIncludes: { "/api/**": ["./data/**"] },
};
export default config;
