export default {
  async rewrites() {
    return [
      { source: "/demo/parent/api/:path*", destination: "/api/:path*" },
      { source: "/demo/staff/api/:path*", destination: "/api/:path*" },
    ];
  },
  ...(process.env.NODE_ENV === "development" && process.env.DESK_LOCAL_DEMO_SECRET
    ? { distDir: process.env.DESK_LOCAL_DEMO_DIST_DIR ?? ".context/local-demo-next" } : {}),
};
