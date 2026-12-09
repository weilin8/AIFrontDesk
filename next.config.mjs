export default {
  ...(process.env.NODE_ENV === "development" && process.env.DESK_LOCAL_DEMO_SECRET
    ? { distDir: ".context/local-demo-next" } : {}),
};
