import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The approval page must never be shown inside another site, where a click could be tricked out of you.
  async headers() {
    return [{ source: "/oauth/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }, { key: "X-Frame-Options", value: "DENY" }, { key: "Referrer-Policy", value: "no-referrer" }] }];
  },
};

export default nextConfig;
