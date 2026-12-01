import type { NextConfig } from "next";

// The browser talks to the Django API through this app's /api proxy, so the
// session cookie is first-party and no CORS is needed. On AWS the load
// balancer routes /api to the API service the same way.
// On Render the API is a private service reached by its internal host:port.
const API_ORIGIN = process.env.DUE_API_HOSTPORT
  ? `http://${process.env.DUE_API_HOSTPORT}`
  : (process.env.DUE_API_ORIGIN ?? "http://localhost:8010");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  devIndicators: false,
  // Live notifications hold a request open for up to five minutes; the proxy's
  // 30-second default would cut them short where /api goes through this app.
  experimental: { proxyTimeout: 330_000 },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
