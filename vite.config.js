import { defineConfig } from "vite";

export default defineConfig({
  /* "/" on our own origin, "/VeltrionOS/" for a GitHub Pages project site:
     `BASE_PATH` is set on the command line by the Pages workflow only. */
  base: process.env.BASE_PATH || "/",
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    // The sandbox preview proxies the dev server under its own host name.
    allowedHosts: true,
    headers: {
      // Lets the service worker claim the whole origin instead of only its
      // own folder, which is what makes /appfs/ and /scram/service/ work.
      "Service-Worker-Allowed": "/",
    },
  },
  preview: { host: "0.0.0.0", port: 4173, allowedHosts: true },
  build: {
    target: "esnext",
    chunkSizeWarningLimit: 2048,
  },
  optimizeDeps: {
    esbuildOptions: { target: "esnext" },
  },
  worker: { format: "es" },
});
