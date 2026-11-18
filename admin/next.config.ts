import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow opening the app as http://127.0.0.1:3000 (fixes HMR / stuck UI)
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
