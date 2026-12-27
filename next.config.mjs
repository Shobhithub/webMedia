/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // LiveKit client and some libs ship ESM; transpile to be safe.
  transpilePackages: ["livekit-client"],
  experimental: {
    // Keep build resilient even when external services are not configured.
    serverComponentsExternalPackages: ["livekit-server-sdk"],
  },
  async headers() {
    return [
      {
        // LiveKit & media require specific COOP/COEP only for screen capture in some browsers.
        // We expose broad default security headers; tune per deployment.
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
