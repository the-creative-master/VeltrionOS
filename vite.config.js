import { defineConfig } from "vite";
import { renameSync } from "node:fs";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("./shell.html", import.meta.url));

/**
 * The app's entry is `shell.html`, not `index.html`: the GitHub Pages deploy
 * publishes the build into the repository root, so `index.html` belongs to the
 * build. Dev still answers on `/`, and the build still ships `index.html`.
 */
function entryRename() {
  return {
    name: "veltrion-entry",
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        const [path, query] = String(request.url || "/").split("?");
        if (path === "/" || path === "/index.html") request.url = `/shell.html${query ? `?${query}` : ""}`;
        next();
      });
    },
    closeBundle() {
      try {
        renameSync("dist/shell.html", "dist/index.html");
      } catch {
        /* nothing was emitted (a --watch build that has not written yet) */
      }
    },
  };
}

export default defineConfig({
  /* "/" on our own origin, "/VeltrionOS/" for a GitHub Pages project site:
     `BASE_PATH` is set on the command line by the Pages workflow only. */
  base: process.env.BASE_PATH || "/",
  plugins: [entryRename()],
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
    rollupOptions: { input: entry },
  },
  /* No `optimizeDeps.esbuildOptions`: Vite 8 pre-bundles with Rolldown and the
     esbuild options are deprecated (they only produced a warning every run). */
  worker: { format: "es" },
});
